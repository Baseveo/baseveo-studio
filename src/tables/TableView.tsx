import { useState } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { Row, Table } from '../api/schemas';
import { FilterBar } from './FilterBar';
import { Pager } from './Pager';
import { RowForm } from './RowForm';
import type { RowQuery } from './rowQuery';
import {
  buildInsert,
  buildUpdate,
  canEditRows,
  displayValue,
  formColumns,
  rowKey,
  type FormFields,
} from './rowValues';
import { SortHeader } from './SortHeader';
import { useRows } from './useRows';

interface TableViewProps {
  readonly client: ApiClient;
  readonly table: Table;
  /** The filters, sort and page shown. */
  readonly query: RowQuery;
  readonly onQueryChange: (query: RowQuery) => void;
}

type Editing = { mode: 'insert' } | { mode: 'edit'; row: Row } | null;

/** Rows of one table, a page at a time, with insert, edit and delete when the table allows it. */
export function TableView({ client, table, query, onQueryChange }: TableViewProps) {
  const { shown, error: loadError, loading, reload } = useRows(client, table, query);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);
  const editable = canEditRows(table);
  const columns = formColumns(table);

  async function save(fields: FormFields): Promise<string | null> {
    if (editing === null) {
      return null;
    }
    const conversion =
      editing.mode === 'insert'
        ? buildInsert(columns, fields)
        : buildUpdate(columns, editing.row, fields);
    if (!conversion.ok) {
      return conversion.error;
    }
    try {
      if (editing.mode === 'insert') {
        await client.insertRow(table.name, conversion.values);
      } else if (Object.keys(conversion.values).length > 0) {
        await client.updateRow(table.name, rowKey(table, editing.row), conversion.values);
      }
    } catch (caught) {
      return errorMessage(caught);
    }
    setEditing(null);
    reload();
    return null;
  }

  async function confirmDelete(row: Row) {
    try {
      await client.deleteRow(table.name, rowKey(table, row));
      setPendingDelete(null);
      setError(null);
      reload();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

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
            onClick={() => {
              setEditing({ mode: 'insert' });
            }}
          >
            Add row
          </button>
        ) : (
          <p>Read only: only tables with a primary key can be edited here.</p>
        )}
      </header>

      {editing !== null && (
        <RowForm
          key={editing.mode === 'edit' ? JSON.stringify(rowKey(table, editing.row)) : 'insert'}
          columns={columns}
          row={editing.mode === 'edit' ? editing.row : undefined}
          onSave={save}
          onCancel={() => {
            setEditing(null);
          }}
        />
      )}

      <FilterBar
        columns={table.columns}
        filters={query.filters}
        error={loadError}
        onChange={(filters) => {
          onQueryChange({ ...query, filters, page: 1 });
        }}
      />
      {error !== null && <p role="alert">{error}</p>}

      <div className="grid">
        <table>
          <thead>
            <tr>
              {table.columns.map((column) => (
                <SortHeader
                  key={column.name}
                  column={column}
                  order={query.order}
                  onSort={(order) => {
                    onQueryChange({ ...query, order, page: 1 });
                  }}
                />
              ))}
              {editable && <th scope="col">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {shown.rows.map((row, index) => {
              // Without a primary key, two rows can be the same.
              const key = editable ? JSON.stringify(rowKey(table, row)) : index;
              return (
                <tr key={key}>
                  {table.columns.map((column) => {
                    const value = row[column.name];
                    return (
                      <td key={column.name} className={value === null ? 'null' : undefined}>
                        {value === null ? 'NULL' : displayValue(value)}
                      </td>
                    );
                  })}
                  {editable && (
                    <td className="actions">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing({ mode: 'edit', row });
                        }}
                      >
                        Edit
                      </button>
                      {pendingDelete === row ? (
                        <>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void confirmDelete(row)}
                          >
                            Confirm deletion
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDelete(null);
                            }}
                          >
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingDelete(row);
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && shown.rows.length === 0 && loadError === null && <p>No rows.</p>}
      </div>

      <Pager shown={shown} query={query} loading={loading} onChange={onQueryChange} />
    </section>
  );
}
