import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ApiClient } from '../api/client';
import { savedScriptsError, type ScriptFolder, type ScriptSummary } from '../api/savedScripts';
import { buildTree, type ScriptTree } from './scriptTree';

/** The scripts and folders saved in the project. */
export interface SavedScripts {
  readonly scripts: readonly ScriptSummary[];
  readonly tree: ScriptTree;
  readonly loaded: boolean;
  /** Why the lists could not be read. */
  readonly error: string | null;
  /** Reads the lists again, after a change; never rejects. */
  readonly reload: () => Promise<void>;
}

/** Reads the saved scripts when the editor opens. */
export function useSavedScripts(client: ApiClient): SavedScripts {
  const [lists, setLists] = useState<{ folders: ScriptFolder[]; scripts: ScriptSummary[] } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const reading = useRef(0);

  const reload = useCallback(async () => {
    reading.current += 1;
    const current = reading.current;
    try {
      const [folders, scripts] = await Promise.all([
        client.savedScripts.listFolders(),
        client.savedScripts.listScripts(),
      ]);
      // Only the last reading counts: two changes may follow each other closely.
      if (reading.current === current) {
        setLists({ folders, scripts });
        setError(null);
      }
    } catch (caught) {
      if (reading.current === current) {
        setError(savedScriptsError(caught));
      }
    }
  }, [client]);

  useEffect(() => {
    void reload();
    return () => {
      reading.current += 1;
    };
  }, [reload]);

  const tree = useMemo(() => buildTree(lists?.folders ?? [], lists?.scripts ?? []), [lists]);
  return { scripts: lists?.scripts ?? [], tree, loaded: lists !== null, error, reload };
}
