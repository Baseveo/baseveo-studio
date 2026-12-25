import { useState } from 'react';

import type { Column, Row, Table } from '../api/schemas';
import { CellEditor } from './CellEditor';
import { rowId, type RowChange } from './changes';
import type { SortKey } from './rowQuery';
import { canEditRows, displayValue, fieldsFromRow, rowKey, type FieldState } from './rowValues';
import { SortHeader } from './SortHeader';

interface RowGridProps {
  readonly table: Table;
  readonly rows: readonly Row[];
  /** Whether there are rows to wait for, so an empty grid says nothing yet. */
  readonly settled: boolean;
  readonly order: readonly SortKey[];
  readonly onSort: (order: readonly SortKey[]) => void;
  readonly changes: readonly RowChange[];
  /** The change that the database refused. */
  readonly failedId: string | null;
  /** Stops the edits, while they are saved. */
  readonly locked: boolean;
  /** The ids of the selected rows. */
  readonly selected: ReadonlySet<string>;
  readonly onSelect: (ids: ReadonlySet<string>) => void;
  /** Keeps the new value of a cell for the next save; returns why it cannot, or null. */
  readonly onEditCell: (row: Row, column: Column, field: FieldState) => string | null;
  readonly onEditRow: (row: Row) => void;
  readonly onEditInsert: (change: Extract<RowChange, { kind: 'insert' }>) => void;
  readonly onUndo: (id: string) => void;
}

/** The id of the row at index: its key, or its place in a view, where two rows can be the same. */
export function gridRowId(table: Table, row: Row, index: number): string {
  return canEditRows(table) ? rowId(rowKey(table, row)) : String(index);
}

function Value({ value, column }: { readonly value: unknown; readonly column?: string }) {
  if (typeof value === 'string' && value.trim() && value.length <= 50) {
    if (column === 'name' && value.includes(' ')) {
      const initials = value
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0))
        .join('');
      return (
        <span className="named-value">
          <span aria-hidden="true" className="initials" data-initials={initials} />
          {value}
        </span>
      );
    }
    if (column === 'plan' || column === 'status') {
      return (
        <span className={'cell-tag ' + column} data-tone={value.toLowerCase()}>
          {value}
        </span>
      );
    }
  }
  return value === null ? 'NULL' : displayValue(value);
}

/** The rows on screen, with the edits that wait. A double click on a cell edits it. */
export function RowGrid({
  table,
  rows,
  settled,
  order,
  onSort,
  changes,
  failedId,
  locked,
  selected,
  onSelect,
  onEditCell,
  onEditRow,
  onEditInsert,
  onUndo,
}: RowGridProps) {
  const [editing, setEditing] = useState<{ id: string; column: string } | null>(null);
  const editable = canEditRows(table);
  const byId = new Map(changes.map((change) => [change.id, change]));
  const ids = rows.map((row, index) => gridRowId(table, row, index));

  function toggle(id: string, checked: boolean) {
    const next = new Set(selected);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    onSelect(next);
  }

  return (
    <div className="grid">
      <table>
        <thead>
          <tr>
            <th scope="col">
              <input
                type="checkbox"
                aria-label="Select all the rows of the page"
                checked={ids.length > 0 && ids.every((id) => selected.has(id))}
                onChange={(event) => {
                  onSelect(new Set(event.target.checked ? ids : []));
                }}
              />
            </th>
            {table.columns.map((column) => (
              <SortHeader key={column.name} column={column} order={order} onSort={onSort} />
            ))}
            {editable && <th scope="col">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {changes.map(
            (change) =>
              change.kind === 'insert' && (
                <tr
                  key={change.id}
                  className={change.id === failedId ? 'inserted failed' : 'inserted'}
                >
                  <td className="marker">New</td>
                  {table.columns.map((column) => {
                    const value = change.values[column.name];
                    return (
                      <td key={column.name} className={value == null ? 'null' : undefined}>
                        {value === undefined ? (
                          'default'
                        ) : (
                          <Value column={column.name} value={value} />
                        )}
                      </td>
                    );
                  })}
                  <td className="actions">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        onEditInsert(change);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        onUndo(change.id);
                      }}
                    >
                      Undo
                    </button>
                  </td>
                </tr>
              ),
          )}
          {rows.map((row, index) => {
            const id = ids[index] ?? '';
            const change = editable ? byId.get(id) : undefined;
            const deleted = change?.kind === 'delete';
            const updated = change?.kind === 'update' ? change.values : {};
            const classes = [deleted && 'deleted', id === failedId && 'failed'].filter(Boolean);
            return (
              <tr key={id} className={classes.length === 0 ? undefined : classes.join(' ')}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select row ${String(index + 1)}`}
                    checked={selected.has(id)}
                    onChange={(event) => {
                      toggle(id, event.target.checked);
                    }}
                  />
                </td>
                {table.columns.map((column) => {
                  const changed = Object.hasOwn(updated, column.name);
                  const current = changed ? { ...row, ...updated } : row;
                  const value = current[column.name];
                  if (editing?.id === id && editing.column === column.name && !locked) {
                    return (
                      <td key={column.name}>
                        <CellEditor
                          column={column}
                          initial={
                            fieldsFromRow([column], current)[column.name] ?? {
                              text: '',
                              isNull: false,
                            }
                          }
                          onKeep={(field) => {
                            const refusal = onEditCell(row, column, field);
                            if (refusal === null) {
                              setEditing(null);
                            }
                            return refusal;
                          }}
                          onCancel={() => {
                            setEditing(null);
                          }}
                        />
                      </td>
                    );
                  }
                  const writable =
                    editable && !deleted && !locked && !column.generated && !column.identity;
                  return (
                    <td
                      key={column.name}
                      className={
                        [value === null && 'null', changed && 'changed']
                          .filter(Boolean)
                          .join(' ') || undefined
                      }
                      title={
                        changed
                          ? `Was ${displayValue(row[column.name]) || 'NULL or empty'}`
                          : undefined
                      }
                      onDoubleClick={
                        writable
                          ? () => {
                              setEditing({ id, column: column.name });
                            }
                          : undefined
                      }
                    >
                      <Value column={column.name} value={value} />
                    </td>
                  );
                })}
                {editable && (
                  <td className="actions">
                    {!deleted && (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => {
                          onEditRow(row);
                        }}
                      >
                        Edit
                      </button>
                    )}
                    {change !== undefined && (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => {
                          onUndo(id);
                        }}
                      >
                        Undo
                      </button>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {settled && rows.length === 0 && <p>No rows.</p>}
    </div>
  );
}
