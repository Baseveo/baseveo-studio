import { useEffect, useState } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { Table } from '../api/schemas';
import { TableList } from './TableList';
import { TableView } from './TableView';

interface TablesPageProps {
  readonly client: ApiClient;
  readonly schema: string;
  /** The table to open, from the URL; null opens the first one. */
  readonly selectedName: string | null;
  readonly onSelect: (name: string) => void;
}

/** Table editor: the tables of the schema beside the rows of the selected one. */
export function TablesPage({ client, schema, selectedName, onSelect }: TablesPageProps) {
  const [tables, setTables] = useState<Table[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    client.listTables(schema).then(
      (listed) => {
        if (current) {
          setTables(listed);
        }
      },
      (caught: unknown) => {
        if (current) {
          setError(errorMessage(caught));
        }
      },
    );
    // A late answer for a schema or client the page no longer shows is dropped.
    return () => {
      current = false;
    };
  }, [client, schema]);

  if (error !== null) {
    return <p role="alert">{error}</p>;
  }
  if (tables === null) {
    return <p>Loading tables…</p>;
  }
  const selected =
    selectedName === null ? tables[0] : tables.find((table) => table.name === selectedName);
  return (
    <div className="tables-page">
      <aside>
        <TableList tables={tables} selectedName={selected?.name ?? null} onSelect={onSelect} />
      </aside>
      {selected === undefined && selectedName !== null && (
        <p role="alert">
          There is no table {selectedName} in {schema}.
        </p>
      )}
      {selected !== undefined && <TableView key={selected.name} client={client} table={selected} />}
    </div>
  );
}
