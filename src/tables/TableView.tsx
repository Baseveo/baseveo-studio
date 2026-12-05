import { useCallback, useEffect, useState } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { Row, Table } from '../api/schemas';
import { RowForm } from './RowForm';
import {
  buildInsert,
  buildUpdate,
  canEditRows,
  displayValue,
  formColumns,
  rowKey,
  type FormFields,
} from './rowValues';

/** Rows per page of the grid. */
export const pageSize = 50;

interface TableViewProps {
  readonly client: ApiClient;
  readonly table: Table;
}

type Editing = { mode: 'insert' } | { mode: 'edit'; row: Row } | null;

/** Rows of one table, a page at a time, with insert, edit and delete when the table allows it. */
export function TableView({ client, table }: TableViewProps) {
  const [rows, setRows] = useState<Row[]>([]);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Editing>(null);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);
  const editable = canEditRows(table);
  const columns = formColumns(table);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(
        await client.readRows(table.name, { limit: pageSize, offset, orderBy: table.primary_key }),
      );
      setError(null);
    } catch (caught) {
      setRows([]);
      setError(errorMessage(caught));
    }
    setLoading(false);
  }, [client, table, offset]);

  useEffect(() => {
    void load();
  }, [load]);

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
    await load();
    return null;
  }

  async function confirmDelete(row: Row) {
    try {
      await client.deleteRow(table.name, rowKey(table, row));
      setPendingDelete(null);
      await load();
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
            RLS désactivée : toute clé qui a les droits sur cette table voit toutes ses lignes.
          </p>
        )}
        {editable ? (
          <button
            type="button"
            onClick={() => {
              setEditing({ mode: 'insert' });
            }}
          >
            Ajouter une ligne
          </button>
        ) : (
          <p>Lecture seule : seules les tables avec une clé primaire se modifient ici.</p>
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

      {error !== null && <p role="alert">{error}</p>}

      <div className="grid">
        <table>
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th key={column.name} scope="col">
                  {column.name} <small>{column.type}</small>
                </th>
              ))}
              {editable && <th scope="col">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const key = JSON.stringify(editable ? rowKey(table, row) : row);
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
                        Modifier
                      </button>
                      {pendingDelete === row ? (
                        <>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void confirmDelete(row)}
                          >
                            Confirmer la suppression
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDelete(null);
                            }}
                          >
                            Garder
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingDelete(row);
                          }}
                        >
                          Supprimer
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && rows.length === 0 && error === null && <p>Aucune ligne.</p>}
      </div>

      <nav aria-label="Pages" className="pages">
        <button
          type="button"
          disabled={offset === 0 || loading}
          onClick={() => {
            setOffset(Math.max(0, offset - pageSize));
          }}
        >
          Précédentes
        </button>
        <span>
          Lignes {rows.length === 0 ? 0 : offset + 1} à {offset + rows.length}
        </span>
        <button
          type="button"
          disabled={rows.length < pageSize || loading}
          onClick={() => {
            setOffset(offset + pageSize);
          }}
        >
          Suivantes
        </button>
      </nav>
    </section>
  );
}
