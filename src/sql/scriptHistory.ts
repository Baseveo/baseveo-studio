/**
 * The scripts run from the SQL editor, kept per browser in localStorage (studio #4, the per-browser
 * state Studio's rules allow): a script can hold a secret, such as a role's password, which must not
 * be copied into the project's database and its backups.
 * @module
 */
import { z } from 'zod';

/** How many scripts the history keeps, most recent first. */
export const historyLimit = 50;

const entrySchema = z.object({ script: z.string(), ranAt: z.string() });
const historySchema = z.array(entrySchema);

/** A script run from the SQL editor, with when it was run (ISO 8601). */
export type HistoryEntry = z.infer<typeof entrySchema>;

/** The localStorage key of a project's history: one list per API base URL. */
export function historyKey(baseURL: string): string {
  return `baseveo-studio.sql-history:${baseURL}`;
}

/** Reads the history; a missing or unreadable entry is an empty history. */
export function readHistory(storage: Storage, key: string): HistoryEntry[] {
  const stored = storage.getItem(key);
  if (stored === null) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    // Another version or a hand edit left something else there: start a new history.
    return [];
  }
  const history = historySchema.safeParse(parsed);
  return history.success ? history.data : [];
}

/** Puts script first, dropping an earlier run of the same script and what is past the limit. */
export function addToHistory(
  history: readonly HistoryEntry[],
  script: string,
  ranAt: Date,
): HistoryEntry[] {
  return [
    { script, ranAt: ranAt.toISOString() },
    ...history.filter((entry) => entry.script !== script),
  ].slice(0, historyLimit);
}

/** Stores history; throws when the browser refuses, such as a full or disabled storage. */
export function writeHistory(storage: Storage, key: string, history: readonly HistoryEntry[]) {
  if (history.length === 0) {
    storage.removeItem(key);
    return;
  }
  storage.setItem(key, JSON.stringify(history));
}
