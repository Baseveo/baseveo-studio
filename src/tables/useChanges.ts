/**
 * The edits of a table that wait to be saved, and their saving.
 * @module
 */
import { useEffect, useState } from 'react';

import { ApiError, errorMessage, outcomeUnknown, type ApiClient } from '../api/client';
import type { Table } from '../api/schemas';
import { changeStatement, countChanges, describeChange, type RowChange } from './changes';

/** The meta service runs at most this many statements in one transaction. */
export const maxStatements = 1000;

/** Why the changes were not saved, and the one at fault when Postgres named it. */
export interface SaveFailure {
  readonly message: string;
  readonly changeId: string | null;
}

/** State of the edits that wait. */
export interface ChangesState {
  readonly changes: readonly RowChange[];
  readonly failure: SaveFailure | null;
  /** What to say of the last save, when some of its rows were gone. */
  readonly notice: string | null;
  readonly saving: boolean;
  readonly setChanges: (changes: readonly RowChange[]) => void;
  /** Saves everything in one transaction; resolves to whether it did. */
  readonly save: () => Promise<boolean>;
}

/** Holds the edits of a table until they are saved or dropped; onUnsaved hears when some wait. */
export function useChanges(
  client: ApiClient,
  schema: string,
  table: Table,
  onUnsaved: (unsaved: boolean) => void,
): ChangesState {
  const [changes, setChanges] = useState<readonly RowChange[]>([]);
  const [failure, setFailure] = useState<SaveFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const unsaved = changes.length > 0;

  useEffect(() => {
    if (!unsaved) {
      return;
    }
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    onUnsaved(true);
    window.addEventListener('beforeunload', warn);
    return () => {
      onUnsaved(false);
      window.removeEventListener('beforeunload', warn);
    };
  }, [unsaved, onUnsaved]);

  async function save(): Promise<boolean> {
    if (changes.length > maxStatements) {
      setFailure({
        message: `A save holds at most ${maxStatements.toLocaleString('en')} rows, and ${changes.length.toLocaleString('en')} changed: undo some, save, and go on.`,
        changeId: null,
      });
      return false;
    }
    setSaving(true);
    setNotice(null);
    try {
      const results = await client.runStatements(
        changes.map((change) => changeStatement(schema, table.name, change)),
      );
      const gone = changes.filter((_change, index) =>
        /^\w+ 0$/.test(results[index]?.command ?? ''),
      );
      setNotice(
        gone.length === 0
          ? null
          : `Saved, but these found no row, deleted or given another key in the meantime: ${gone.map(describeChange).join('; ')}.`,
      );
      setChanges([]);
      setFailure(null);
      return true;
    } catch (caught) {
      const failed =
        caught instanceof ApiError && caught.statement !== undefined
          ? changes[caught.statement]
          : undefined;
      const message = errorMessage(caught);
      setFailure({
        message: outcomeUnknown(caught)
          ? `${message} It is not known whether the changes were saved: open the table in another tab to check before you save again.`
          : `Nothing was saved. ${failed === undefined ? '' : `Refused: ${describeChange(failed)}. `}${message}`,
        changeId: failed?.id ?? null,
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  return {
    changes,
    failure,
    notice,
    saving,
    setChanges: (next) => {
      setChanges(next);
      setFailure(null);
      setNotice(null);
    },
    save,
  };
}

/** "3 changes" for the bar of the changes that wait. */
export function changesLabel(changes: readonly RowChange[]): string {
  const count = countChanges(changes);
  return `${count.toLocaleString('en')} ${count === 1 ? 'change' : 'changes'}`;
}
