import { useRef, useState } from 'react';

import type { ApiClient } from '../api/client';
import { isMissingScript, savedScriptsError } from '../api/savedScripts';
import type { Place } from './PlaceDialog';
import { changeTab, withPlainLineEnds, type Tab } from './tabs';
import type { OpenTabsState } from './useOpenTabs';

/** What saving a tab waits for. */
export type SavingQuestion = {
  readonly tab: Tab;
  /** Whether the tab closes once saved. */
  readonly thenClose: boolean;
} & (
  | { readonly ask: 'place' }
  /** Someone saved another text since the tab read it. */
  | { readonly ask: 'replace' }
);

/** Saves tabs in the project. */
export interface ScriptSaving {
  readonly question: SavingQuestion | null;
  readonly save: (tabId: string, thenClose?: boolean) => Promise<void>;
  /** Saves the tab of the question as a new script; rejects when it fails. */
  readonly saveAt: (place: Place) => Promise<void>;
  /** Replaces what someone else saved. */
  readonly replace: () => Promise<void>;
  /** Saves under another name what the question would replace. */
  readonly keepBoth: () => void;
  readonly dismiss: () => void;
}

interface SavingOptions {
  readonly client: ApiClient;
  readonly tabs: Pick<OpenTabsState, 'latest' | 'change'>;
  readonly onSaved: (tab: Tab, thenClose: boolean) => void;
  readonly onProblem: (message: string) => void;
}

/** The tab, no longer tied to a saved script: its text is only here. */
export const detached = { scriptId: null, baseline: '' } as const;

/** Saves the scripts of the tabs, and never replaces a text that the user has not seen. */
export function useScriptSaving(options: SavingOptions): ScriptSaving {
  const { client, tabs, onSaved, onProblem } = options;
  const [question, setQuestion] = useState<SavingQuestion | null>(null);
  const underWay = useRef(new Set<string>());
  const api = client.savedScripts;

  async function update(tab: Tab, scriptId: string, thenClose: boolean, replacing: boolean) {
    if (underWay.current.has(tab.id)) {
      return;
    }
    underWay.current.add(tab.id);
    const content = tab.script;
    try {
      if (!replacing) {
        const saved = withPlainLineEnds((await api.readScript(scriptId)).content);
        if (saved !== tab.baseline && saved !== content) {
          setQuestion({ ask: 'replace', tab, thenClose });
          return;
        }
      }
      await api.updateScript(scriptId, { content });
      tabs.change((open) => changeTab(open, tab.id, { baseline: content }));
      onSaved(tab, thenClose);
    } catch (caught) {
      if (isMissingScript(caught)) {
        tabs.change((open) => changeTab(open, tab.id, detached));
        onProblem('This script was deleted elsewhere: save it again as a new one.');
        setQuestion({ ask: 'place', tab, thenClose });
      } else {
        onProblem(`Not saved. ${savedScriptsError(caught)}`);
      }
    } finally {
      underWay.current.delete(tab.id);
    }
  }

  return {
    question,
    dismiss: () => {
      setQuestion(null);
    },
    save: async (tabId, thenClose = false) => {
      const tab = tabs.latest().tabs.find((candidate) => candidate.id === tabId);
      if (tab === undefined) {
        return;
      }
      if (tab.scriptId === null) {
        setQuestion({ ask: 'place', tab, thenClose });
      } else {
        await update(tab, tab.scriptId, thenClose, false);
      }
    },
    saveAt: async ({ name, folderId }) => {
      if (question === null) {
        return;
      }
      const { tab, thenClose } = question;
      const { id } = await api.createScript(name, folderId, tab.script);
      tabs.change((open) => changeTab(open, tab.id, { name, scriptId: id, baseline: tab.script }));
      setQuestion(null);
      onSaved(tab, thenClose);
    },
    replace: async () => {
      if (question !== null && question.tab.scriptId !== null) {
        setQuestion(null);
        await update(question.tab, question.tab.scriptId, question.thenClose, true);
      }
    },
    keepBoth: () => {
      if (question !== null) {
        tabs.change((open) => changeTab(open, question.tab.id, detached));
        setQuestion({ ...question, ask: 'place' });
      }
    },
  };
}
