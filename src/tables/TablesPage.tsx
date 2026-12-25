import { Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { Table } from '../api/schemas';
import { parseRowQuery, writeRowQuery } from './rowQuery';
import { TableCreate } from './TableCreate';
import { TableList } from './TableList';
import { TableView } from './TableView';

interface TablesPageProps {
  readonly client: ApiClient;
  readonly schema: string;
  /** The table to open, from the URL; null opens the first one. */
  readonly selectedName: string | null;
  /** The filters, sort and page of the table, as the URL writes them. */
  readonly query: string;
  /** Opens a table, or the first one for null, with the filters, sort and page of query. */
  readonly onOpen: (name: string | null, query: string) => void;
  /** The screen where policies are written, and how to go there. */
  readonly policiesHref: string;
  readonly onOpenPolicies: () => void;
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
  policiesHref,
  onOpenPolicies,
  onUnsaved,
}: TablesPageProps) {
  const [tables, setTables] = useState<Table[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const shown = useRef(true);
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

  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);

  /** Reads the tables again after a change to one of them, and opens it under the name it has now. */
  async function structureChanged(name: string | null, previous: string | null) {
    try {
      const listed = await client.listTables(schema);
      // The user may have gone to another screen in the meantime.
      if (shown.current) {
        setTables(listed);
        setCreating(false);
        if (name !== previous) {
          onOpen(name, '');
        }
      }
      return null;
    } catch (caught) {
      return `The SQL has run, but the tables could not be read again: ${errorMessage(caught)}`;
    }
  }

  if (error !== null) {
    return <p role="alert">{error}</p>;
  }
  if (tables === null) {
    return <p>Loading tables…</p>;
  }
  const visibleTables = tables.filter((t) =>
    t.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div className="tables-page">
      <aside>
        <h2>Tables</h2>
        <div className="table-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search tables"
            placeholder="Search tables"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setCreating(true);
          }}
        >
          <Plus size={15} aria-hidden="true" /> New table
        </button>
        {visibleTables.length === 0 && tables.length > 0 ? (
          <p role="status">No matching tables.</p>
        ) : (
          <TableList
            tables={visibleTables}
            selectedName={selected?.name ?? null}
            onSelect={(name) => {
              // Filters and sort name columns of the table that is left.
              onOpen(name, '');
            }}
          />
        )}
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
          onStructureChanged={(name) => structureChanged(name, selected.name)}
          onQueryChange={(next) => {
            onOpen(selected.name, writeRowQuery(next));
          }}
        />
      )}
      {creating && (
        <TableCreate
          client={client}
          schema={schema}
          policiesHref={policiesHref}
          onOpenPolicies={onOpenPolicies}
          onCreated={(name) => structureChanged(name, null)}
          onClose={() => {
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}
