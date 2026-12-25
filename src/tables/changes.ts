/**
 * The edits of a table that wait to be saved. They are saved together, in the order they were
 * made, in one transaction.
 * @module
 */
import {
  deleteStatement,
  insertStatement,
  updateStatement,
  type SqlValues,
  type Statement,
} from '../database/sql';

/** An edit that waits: a new row, new values for a row, or a deletion. */
export type RowChange =
  | { readonly kind: 'insert'; readonly id: string; readonly values: SqlValues }
  | {
      readonly kind: 'update';
      readonly id: string;
      readonly key: SqlValues;
      readonly values: SqlValues;
    }
  | { readonly kind: 'delete'; readonly id: string; readonly key: SqlValues };

/** The identity of the row whose primary key is key, among the rows and the changes. */
export function rowId(key: SqlValues): string {
  return JSON.stringify(key);
}

/** Puts change in the place of the one with the same id, or at the end. */
function put(changes: readonly RowChange[], change: RowChange): readonly RowChange[] {
  return changes.some(({ id }) => id === change.id)
    ? changes.map((existing) => (existing.id === change.id ? change : existing))
    : [...changes, change];
}

/** Removes the change with this id. */
export function undoChange(changes: readonly RowChange[], id: string): readonly RowChange[] {
  return changes.filter((change) => change.id !== id);
}

/** Sets the values that differ from the row's; without any, the row has no change left. */
export function queueUpdate(
  changes: readonly RowChange[],
  key: SqlValues,
  values: SqlValues,
): readonly RowChange[] {
  const id = rowId(key);
  return Object.keys(values).length === 0
    ? undoChange(changes, id)
    : put(changes, { kind: 'update', id, key, values });
}

/** Adds a new row, or replaces the values of the one that already waits under id. */
export function queueInsert(
  changes: readonly RowChange[],
  id: string,
  values: SqlValues,
): readonly RowChange[] {
  return put(changes, { kind: 'insert', id, values });
}

/** Deletes rows; their other edits no longer matter. */
export function queueDeletes(
  changes: readonly RowChange[],
  keys: readonly SqlValues[],
): readonly RowChange[] {
  const deleted = new Set(keys.map(rowId));
  return [
    ...changes.filter((change) => !deleted.has(change.id)),
    ...keys.map((key) => ({ kind: 'delete' as const, id: rowId(key), key })),
  ];
}

/** How many changes the user made: every edited cell, new row and deleted row. */
export function countChanges(changes: readonly RowChange[]): number {
  return changes.reduce(
    (count, change) => count + (change.kind === 'update' ? Object.keys(change.values).length : 1),
    0,
  );
}

/** The statement that saves change. */
export function changeStatement(schema: string, table: string, change: RowChange): Statement {
  switch (change.kind) {
    case 'insert':
      return insertStatement(schema, table, change.values, { returning: true });
    case 'update':
      return updateStatement(schema, table, change.key, change.values);
    case 'delete':
      return deleteStatement(schema, table, change.key);
  }
}

/** Names a change in a message: 'the change of the row id = 4'. */
export function describeChange(change: RowChange): string {
  if (change.kind === 'insert') {
    return 'a new row';
  }
  const key = Object.entries(change.key)
    .map(([column, value]) => `${column} = ${value ?? 'NULL'}`)
    .join(', ');
  return `the ${change.kind === 'update' ? 'change' : 'deletion'} of the row ${key}`;
}
