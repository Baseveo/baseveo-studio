import { useState } from 'react';

import type { ApiClient } from '../api/client';
import type { Row, Table } from '../api/schemas';
import { queueDeletes, queueInsert, queueUpdate, undoChange, type RowChange } from './changes';
import { ExportPanel } from './ExportPanel';
import { FilterBar } from './FilterBar';
import { Pager } from './Pager';
import { RowForm } from './RowForm';
import { gridRowId, RowGrid } from './RowGrid';
import type { RowQuery } from './rowQuery';
import {
  buildInsert,
  buildUpdate,
  canEditRows,
  fieldsFromRow,
  formColumns,
  rowKey,
  type FormFields,
} from './rowValues';
import { SidePanel } from './SidePanel';
import { changesLabel, useChanges } from './useChanges';
import { useRows, type ShownRows } from './useRows';

interface TableViewProps {
  readonly client: ApiClient;
  readonly schema: string;
  readonly table: Table;
  /** The filters, sort and page shown. */
  readonly query: RowQuery;
  readonly onQueryChange: (query: RowQuery) => void;
  /** Hears whether edits wait to be saved, which leaving the table would lose. */
  readonly onUnsaved: (unsaved: boolean) => void;
}

/** The row in the panel: a new one, maybe already waiting, or one of the table. */
type Editing =
  | { readonly mode: 'insert'; readonly id: string; readonly fields: FormFields }
  | { readonly mode: 'update'; readonly row: Row };

const nothingSelected: ReadonlySet<string> = new Set();

/**
 * Rows of one table, a page at a time. Edits wait on screen until they are saved together, when
 * the table allows them.
 */
export function TableView({
  client,
  schema,
  table,
  query,
  onQueryChange,
  onUnsaved,
}: TableViewProps) {
  const { shown, error, loading, reload } = useRows(client, table, query);
  const { changes, failure, notice, saving, setChanges, save } = useChanges(
    client,
    schema,
    table,
    onUnsaved,
  );
  const [editing, setEditing] = useState<Editing | null>(null);
  const [exporting, setExporting] = useState(false);
  const [inserted, setInserted] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // A selection is of the rows on screen: other rows, or the same ones read again, start anew.
  const [selection, setSelection] = useState<{ of: ShownRows; ids: ReadonlySet<string> } | null>(
    null,
  );
  const selected = selection?.of === shown ? selection.ids : nothingSelected;
  const editable = canEditRows(table);
  const columns = formColumns(table);

  function select(ids: ReadonlySet<string>) {
    setSelection({ of: shown, ids });
    setConfirmingDelete(false);
  }

  /** Row with the edits that wait. */
  function withChanges(row: Row): Row {
    const change = changes.find(({ id }) => id === gridRowId(table, row, 0));
    return change?.kind === 'update' ? { ...row, ...change.values } : row;
  }

  function keepRow(row: Row, fields: FormFields): string | null {
    const conversion = buildUpdate(columns, row, fields);
    if (!conversion.ok) {
      return conversion.error;
    }
    setChanges(queueUpdate(changes, rowKey(table, row), conversion.values));
    return null;
  }

  function keepPanel(fields: FormFields): string | null {
    if (editing === null) {
      return null;
    }
    let refusal: string | null = null;
    if (editing.mode === 'update') {
      refusal = keepRow(editing.row, fields);
    } else {
      const conversion = buildInsert(columns, fields);
      if (conversion.ok) {
        setChanges(queueInsert(changes, editing.id, conversion.values));
      } else {
        refusal = conversion.error;
      }
    }
    if (refusal === null) {
      setEditing(null);
    }
    return refusal;
  }

  const selectedRows = shown.rows.filter((row, index) =>
    selected.has(gridRowId(table, row, index)),
  );

  function deleteSelected() {
    setChanges(
      queueDeletes(
        changes,
        selectedRows.map((row) => rowKey(table, row)),
      ),
    );
    select(nothingSelected);
  }

  async function saveAll() {
    if (await save()) {
      setEditing(null);
      reload();
    }
  }

  const rowsLabel = selected.size === 1 ? '1 row' : `${String(selected.size)} rows`;
  return (
    <section aria-label={`Table ${table.name}`}>
      <header className="table-header">
        <h2>{table.name}</h2>
        {table.kind === 'table' && !table.row_level_security && (
          <p className="warning">
            RLS disabled: any key with privileges on this table sees all its rows.
          </p>
        )}
        {editable ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setExporting(false);
              setEditing({
                mode: 'insert',
                id: `new ${String(inserted)}`,
                fields: fieldsFromRow(columns),
              });
              setInserted(inserted + 1);
            }}
          >
            Add row
          </button>
        ) : (
          <p>Read only: only tables with a primary key can be edited here.</p>
        )}
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setExporting(true);
          }}
        >
          Export
        </button>
        {editable && selected.size > 0 && !confirmingDelete && (
          <button
            type="button"
            className="danger"
            disabled={saving}
            onClick={() => {
              setConfirmingDelete(true);
            }}
          >
            Delete {rowsLabel}
          </button>
        )}
        {editable && selected.size > 0 && confirmingDelete && (
          <>
            <button type="button" className="danger" disabled={saving} onClick={deleteSelected}>
              Confirm deletion of {rowsLabel}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingDelete(false);
              }}
            >
              Keep
            </button>
          </>
        )}
      </header>

      <FilterBar
        columns={table.columns}
        filters={query.filters}
        error={error}
        onChange={(filters) => {
          onQueryChange({ ...query, filters, page: 1 });
        }}
      />

      {notice !== null && <p role="status">{notice}</p>}
      {changes.length > 0 && (
        <ChangeBar
          changes={changes}
          failure={failure?.message ?? null}
          saving={saving}
          onSave={() => void saveAll()}
          onDiscard={() => {
            setEditing(null);
            setChanges([]);
          }}
        />
      )}

      <RowGrid
        table={table}
        rows={shown.rows}
        settled={!loading && error === null}
        order={query.order}
        onSort={(order) => {
          onQueryChange({ ...query, order, page: 1 });
        }}
        changes={changes}
        failedId={failure?.changeId ?? null}
        locked={saving}
        selected={selected}
        onSelect={select}
        onEditCell={(row, column, field) =>
          keepRow(row, { ...fieldsFromRow(columns, withChanges(row)), [column.name]: field })
        }
        onEditRow={(row) => {
          setExporting(false);
          setEditing({ mode: 'update', row });
        }}
        onEditInsert={(change) => {
          setExporting(false);
          setEditing({
            mode: 'insert',
            id: change.id,
            fields: fieldsFromRow(columns, change.values),
          });
        }}
        onUndo={(id) => {
          setChanges(undoChange(changes, id));
        }}
      />
      <Pager shown={shown} query={query} loading={loading} onChange={onQueryChange} />

      {exporting && (
        <ExportPanel
          client={client}
          schema={schema}
          table={table}
          query={query}
          selectedRows={selectedRows}
          unsaved={changes.length > 0}
          onClose={() => {
            setExporting(false);
          }}
        />
      )}
      {editing !== null && !saving && (
        <SidePanel
          title={editing.mode === 'insert' ? `New row in ${table.name}` : `Row of ${table.name}`}
          onClose={() => {
            setEditing(null);
          }}
        >
          <RowForm
            key={editing.mode === 'insert' ? editing.id : gridRowId(table, editing.row, 0)}
            columns={columns}
            initial={
              editing.mode === 'insert'
                ? editing.fields
                : fieldsFromRow(columns, withChanges(editing.row))
            }
            existing={editing.mode === 'update'}
            onKeep={keepPanel}
            onCancel={() => {
              setEditing(null);
            }}
          />
        </SidePanel>
      )}
    </section>
  );
}

interface ChangeBarProps {
  readonly changes: readonly RowChange[];
  readonly failure: string | null;
  readonly saving: boolean;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
}

/** How many edits wait, and the two ways to end them. */
function ChangeBar({ changes, failure, saving, onSave, onDiscard }: ChangeBarProps) {
  return (
    <div role="group" aria-label="Unsaved changes" className="change-bar">
      <strong>{changesLabel(changes)}</strong>
      <button type="button" className="primary" disabled={saving} onClick={onSave}>
        {saving ? 'Saving…' : 'Save changes'}
      </button>
      <button type="button" disabled={saving} onClick={onDiscard}>
        Discard
      </button>
      {failure !== null && <p role="alert">{failure}</p>}
    </div>
  );
}
