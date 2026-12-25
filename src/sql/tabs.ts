/**
 * The open tabs of the SQL editor, kept per browser in localStorage like the history: a script
 * can hold a secret, which must not reach the project's database unless the user saves it.
 * @module
 */
import { z } from 'zod';

const tabSchema = z.object({
  id: z.string(),
  name: z.string(),
  script: z.string(),
  /** The text that closing the tab does not lose: a script differs from it once edited. */
  baseline: z.string(),
  /** The saved script that it is, or null. */
  scriptId: z.string().nullable().default(null),
});
const openTabsSchema = z.object({ tabs: z.array(tabSchema).min(1), activeId: z.string() });

/** An open script. */
export type Tab = z.infer<typeof tabSchema>;

/** The open tabs, never empty, and the one shown. */
export interface OpenTabs {
  readonly tabs: readonly Tab[];
  readonly activeId: string;
}

/** What a tab opens with. */
export type NewTab = Omit<Tab, 'id'>;

/** The localStorage key of a project's tabs. */
export function tabsKey(baseURL: string): string {
  return `baseveo-studio.sql-tabs:${baseURL}`;
}

/** An ID no other tab has; crypto.randomUUID is missing on a page served without TLS. */
function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/** Whether closing tab would lose what was typed in it. */
export function isEdited(tab: Tab): boolean {
  return tab.script !== tab.baseline && (tab.scriptId !== null || tab.script.trim() !== '');
}

/** The tab shown. */
export function activeTab({ tabs, activeId }: OpenTabs): Tab {
  const tab = tabs.find((candidate) => candidate.id === activeId) ?? tabs[0];
  if (tab === undefined) {
    throw new Error('the SQL editor always has a tab');
  }
  return tab;
}

/** The first "Query N" that no tab is named. */
function nextName(tabs: readonly Tab[]): string {
  const names = new Set(tabs.map((tab) => tab.name));
  let number = 1;
  while (names.has(`Query ${String(number)}`)) {
    number += 1;
  }
  return `Query ${String(number)}`;
}

/** Adds an empty tab at the end and shows it. */
export function addTab(open: OpenTabs | null): OpenTabs {
  const tabs = open?.tabs ?? [];
  const tab = { id: newId(), name: nextName(tabs), script: '', baseline: '', scriptId: null };
  return { tabs: [...tabs, tab], activeId: tab.id };
}

/** A text as the editor holds it: another ending of its lines would look like an edit. */
export function withPlainLineEnds(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/** Opens a script in a new tab, or in the one shown when nothing was typed in it. */
export function openTab(open: OpenTabs, { script, baseline, ...rest }: NewTab): OpenTabs {
  const tab = {
    ...rest,
    id: newId(),
    script: withPlainLineEnds(script),
    baseline: withPlainLineEnds(baseline),
  };
  const shown = activeTab(open);
  const replaced = shown.script === '' && shown.baseline === '' && shown.scriptId === null;
  return {
    tabs: replaced
      ? open.tabs.map((other) => (other.id === shown.id ? tab : other))
      : [...open.tabs, tab],
    activeId: tab.id,
  };
}

/** Changes the tab id. */
export function changeTab(open: OpenTabs, id: string, change: Partial<NewTab>): OpenTabs {
  return {
    ...open,
    tabs: open.tabs.map((tab) => (tab.id === id ? { ...tab, ...change } : tab)),
  };
}

/** Closes the tab id; its neighbour shows, and an empty tab replaces the last one. */
export function closeTab(open: OpenTabs, id: string): OpenTabs {
  const index = open.tabs.findIndex((tab) => tab.id === id);
  const tabs = open.tabs.filter((tab) => tab.id !== id);
  if (tabs.length === 0) {
    return addTab(null);
  }
  const neighbour = tabs[Math.min(index, tabs.length - 1)] ?? tabs[0];
  return { tabs, activeId: open.activeId === id && neighbour ? neighbour.id : open.activeId };
}

/** Puts the tab id at a place, counted from 0; a place out of the bar changes nothing. */
export function moveTab(open: OpenTabs, id: string, place: number): OpenTabs {
  const moved = open.tabs.find((tab) => tab.id === id);
  if (moved === undefined || place < 0 || place >= open.tabs.length) {
    return open;
  }
  const tabs = open.tabs.filter((tab) => tab.id !== id);
  return { ...open, tabs: [...tabs.slice(0, place), moved, ...tabs.slice(place)] };
}

/** Reads the tabs written in stored; null when it holds none. */
export function parseTabs(stored: string | null): OpenTabs | null {
  if (stored === null) {
    return null;
  }
  try {
    return openTabsSchema.safeParse(JSON.parse(stored)).data ?? null;
  } catch {
    // Another version or a hand edit left something else there: start anew.
    return null;
  }
}

/** The tabs another window of the browser wrote, still showing the tab shown here. */
export function adoptTabs(open: OpenTabs, stored: OpenTabs): OpenTabs {
  const kept = stored.tabs.some((tab) => tab.id === open.activeId);
  return { tabs: stored.tabs, activeId: kept ? open.activeId : stored.activeId };
}
