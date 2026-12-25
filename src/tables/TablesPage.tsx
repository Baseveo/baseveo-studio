import { useCallback, useEffect, useMemo, useState } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { Table } from '../api/schemas';
import { parseRowQuery, writeRowQuery } from './rowQuery';
import { TableList } from './TableList';
import { TableView } from './TableView';

interface TablesPageProps {
  readonly client: ApiClient;
  readonly schema: string;
  /** The table to open, from the URL; null opens the first one. */
  readonly selectedName: string | null;
  /** The filters, sort and page of the table, as the URL writes them. */
  readonly query: string;
  /** Opens a table, with the filters, sort and page of query. */
  readonly onOpen: (name: string, query: string) => void;
  /** Hears which table has edits that are not saved, or null when none has. */
  readonly onUnsaved: (table: string | null) => void;
}

/** Table editor: the tables of the schema beside the rows of the selected one. */
export function TablesPage({
  client,
  schema,
  selectedName,
  query,
  onOpen,
  onUnsaved,
}: TablesPageProps) {
  const [tables, setTables] = useState<Table[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rowQuery = useMemo(() => parseRowQuery(query), [query]);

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

  const selected =
    selectedName === null ? tables?.[0] : tables?.find((table) => table.name === selectedName);
  const openedName = selected?.name ?? null;
  const reportUnsaved = useCallback(
    (unsaved: boolean) => {
      onUnsaved(unsaved ? openedName : null);
    },
    [onUnsaved, openedName],
  );

  if (error !== null) {
    return <p role="alert">{error}</p>;
  }
  if (tables === null) {
    return <p>Loading tables…</p>;
  }
  return (
    <div className="tables-page">
      <aside>
        <TableList
          tables={tables}
          selectedName={selected?.name ?? null}
          onSelect={(name) => {
            // Filters and sort name columns of the table that is left.
            onOpen(name, '');
          }}
        />
      </aside>
      {selected === undefined && selectedName !== null && (
        <p role="alert">
          There is no table {selectedName} in {schema}.
        </p>
      )}
      {selected !== undefined && (
        <TableView
          key={selected.name}
          client={client}
          schema={schema}
          table={selected}
          query={rowQuery}
          onUnsaved={reportUnsaved}
          onQueryChange={(next) => {
            onOpen(selected.name, writeRowQuery(next));
          }}
        />
      )}
    </div>
  );
}
