import { Table2, Plus, Download, Upload, Columns3, Rows3 } from 'lucide-react';
import { useState } from 'react';

import type { ApiClient } from '../api/client';
import type { Row, Table } from '../api/schemas';
import { queueDeletes, queueInsert, queueUpdate, undoChange, type RowChange } from './changes';
import { ExportPanel } from './ExportPanel';
import { FilterBar } from './FilterBar';
import { Pager } from './Pager';
import { RowForm } from './RowForm';
import { ImportPanel } from './ImportPanel';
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
import { TableStructure } from './TableStructure';
import { changesLabel, useChanges } from './useChanges';
import { useUnsaved } from './useUnsaved';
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
  /**
   * Hears that the structure changed, and the name the table has now, null once dropped; resolves
   * to what then went wrong, or null.
   */
  readonly onStructureChanged: (name: string | null) => Promise<string | null>;
}

/** The panel open: a new row, maybe already waiting, a row of the table, a file or the structure. */
type Panel =
  | { readonly kind: 'insert'; readonly id: string; readonly fields: FormFields }
  | { readonly kind: 'update'; readonly row: Row }
  | { readonly kind: 'export' }
  | { readonly kind: 'import' }
  | { readonly kind: 'structure' };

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
  onStructureChanged,
}: TableViewProps) {
  const { shown, error, loading, reload } = useRows(client, table, query);
  const { changes, failure, notice, saving, setChanges, save } = useChanges(client, schema, table);
  const [compact, setCompact] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [importing, setImporting] = useState(false);
  const busy = saving || importing;
  useUnsaved(changes.length > 0 || importing, onUnsaved);
  const [inserted, setInserted] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // A selection is of the rows on screen: other rows, or the same ones read again, start anew.
  const [selection, setSelection] = useState<{ of: ShownRows; ids: ReadonlySet<string> } | null>(
    null,
  );
  const selected = selection?.of === shown ? selection.ids : nothingSelected;
  const editable = canEditRows(table);
  const columns = formColumns(table);

  function closePanel() {
    setPanel(null);
  }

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
    let refusal: string | null = null;
    if (panel?.kind === 'update') {
      refusal = keepRow(panel.row, fields);
    } else if (panel?.kind === 'insert') {
      const conversion = buildInsert(columns, fields);
      if (conversion.ok) {
        setChanges(queueInsert(changes, panel.id, conversion.values));
      } else {
        refusal = conversion.error;
      }
    }
    if (refusal === null) {
      setPanel(null);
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
      setPanel(null);
      reload();
    }
  }

  const rowsLabel = selected.size === 1 ? '1 row' : `${String(selected.size)} rows`;
  return (
    <section
      className={compact ? 'table-view compact' : 'table-view'}
      aria-label={`Table ${table.name}`}
    >
      <header className="table-header">
        <h2>
          <Table2 size={21} aria-hidden="true" />
          {table.name}
        </h2>
        <button
          type="button"
          aria-label="Compact rows"
          title="Compact rows"
          aria-pressed={compact}
          onClick={() => {
            setCompact(!compact);
          }}
        >
          <Rows3 size={16} aria-hidden="true" />
        </button>
        {table.kind === 'table' && !table.row_level_security && (
          <p className="warning">
            RLS disabled: any key with privileges on this table sees all its rows.
          </p>
        )}
        {editable ? (
          <button
            type="button"
            className="insert-row"
            disabled={busy}
            onClick={() => {
              setPanel({
                kind: 'insert',
                id: `new ${String(inserted)}`,
                fields: fieldsFromRow(columns),
              });
              setInserted(inserted + 1);
            }}
          >
            <Plus size={16} aria-hidden="true" /> Add row
          </button>
        ) : (
          <p>Read only: only tables with a primary key can be edited here.</p>
        )}
        {table.kind === 'table' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPanel({ kind: 'import' });
            }}
          >
            <Upload size={15} aria-hidden="true" /> Import
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setPanel({ kind: 'export' });
          }}
        >
          <Download size={15} aria-hidden="true" /> Export
        </button>
        {table.kind === 'table' && (
          <button
            type="button"
            disabled={busy || changes.length > 0}
            title={changes.length > 0 ? 'Save or discard the changes first' : undefined}
            onClick={() => {
              setPanel({ kind: 'structure' });
            }}
          >
            <Columns3 size={15} aria-hidden="true" /> Structure
          </button>
        )}
        {editable && selected.size > 0 && !confirmingDelete && (
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => {
              setConfirmingDelete(true);
            }}
          >
            Delete {rowsLabel}
          </button>
        )}
        {editable && selected.size > 0 && confirmingDelete && (
          <>
            <button type="button" className="danger" disabled={busy} onClick={deleteSelected}>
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
          locked={busy}
          onSave={() => void saveAll()}
          onDiscard={() => {
            setPanel(null);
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
        locked={busy}
        selected={selected}
        onSelect={select}
        onEditCell={(row, column, field) =>
          keepRow(row, { ...fieldsFromRow(columns, withChanges(row)), [column.name]: field })
        }
        onEditRow={(row) => {
          setPanel({ kind: 'update', row });
        }}
        onEditInsert={(change) => {
          setPanel({
            kind: 'insert',
            id: change.id,
            fields: fieldsFromRow(columns, change.values),
          });
        }}
        onUndo={(id) => {
          setChanges(undoChange(changes, id));
        }}
      />
      <Pager shown={shown} query={query} loading={loading} onChange={onQueryChange} />

      {panel?.kind === 'export' && (
        <ExportPanel
          client={client}
          schema={schema}
          table={table}
          query={query}
          selectedRows={selectedRows}
          unsaved={changes.length > 0}
          onClose={closePanel}
        />
      )}
      {panel?.kind === 'structure' && (
        <TableStructure
          client={client}
          schema={schema}
          table={table}
          onChanged={onStructureChanged}
          onClose={closePanel}
        />
      )}
      {panel?.kind === 'import' && (
        <ImportPanel
          client={client}
          schema={schema}
          table={table}
          onRunning={setImporting}
          onImported={reload}
          onClose={closePanel}
        />
      )}
      {(panel?.kind === 'insert' || panel?.kind === 'update') && !saving && (
        <SidePanel
          title={panel.kind === 'insert' ? `New row in ${table.name}` : `Row of ${table.name}`}
          onClose={closePanel}
        >
          <RowForm
            key={panel.kind === 'insert' ? panel.id : gridRowId(table, panel.row, 0)}
            columns={columns}
            initial={
              panel.kind === 'insert'
                ? panel.fields
                : fieldsFromRow(columns, withChanges(panel.row))
            }
            existing={panel.kind === 'update'}
            onKeep={keepPanel}
            onCancel={closePanel}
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
  /** Stops the two buttons. */
  readonly locked: boolean;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
}

/** How many edits wait, and the two ways to end them. */
function ChangeBar({ changes, failure, saving, locked, onSave, onDiscard }: ChangeBarProps) {
  return (
    <div role="group" aria-label="Unsaved changes" className="change-bar">
      <strong>{changesLabel(changes)}</strong>
      <button type="button" className="primary" disabled={locked} onClick={onSave}>
        {saving ? 'Saving…' : 'Save changes'}
      </button>
      <button type="button" disabled={locked} onClick={onDiscard}>
        Discard
      </button>
      {failure !== null && <p role="alert">{failure}</p>}
    </div>
  );
}
