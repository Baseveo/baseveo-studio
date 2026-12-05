import { useMemo, useState } from 'react';

import { createApiClient, errorMessage } from './api/client';
import { ConnectionForm } from './connection/ConnectionForm';
import {
  clearConnection,
  loadConnection,
  saveConnection,
  type Connection,
} from './connection/connection';
import { FilesPage } from './files/FilesPage';
import { SqlEditor } from './sql/SqlEditor';
import { TablesPage } from './tables/TablesPage';
import { UsersPage } from './users/UsersPage';

interface AppProps {
  /** Where the connection is kept; sessionStorage in the browser. */
  readonly storage?: Storage;
  /** Replaced in tests. */
  readonly fetchFunction?: typeof fetch;
}

const pages = [
  { name: 'tables', label: 'Tables' },
  { name: 'sql', label: 'Éditeur SQL' },
  { name: 'users', label: 'Utilisateurs' },
  { name: 'files', label: 'Fichiers' },
] as const;

type PageName = (typeof pages)[number]['name'];

/** Root of the Studio dashboard. */
export function App({ storage = sessionStorage, fetchFunction = fetch }: AppProps) {
  const [connection, setConnection] = useState<Connection | null>(() => loadConnection(storage));
  const [page, setPage] = useState<PageName>('tables');
  const client = useMemo(
    () => (connection === null ? null : createApiClient(connection, fetchFunction)),
    [connection, fetchFunction],
  );

  async function connect(candidate: Connection): Promise<string | null> {
    try {
      // Listing the schema checks the URL, the key and the schema in one call.
      await createApiClient(candidate, fetchFunction).listTables(candidate.schema);
    } catch (caught) {
      return errorMessage(caught);
    }
    saveConnection(storage, candidate);
    setConnection(candidate);
    return null;
  }

  function disconnect() {
    clearConnection(storage);
    setConnection(null);
  }

  if (connection === null || client === null) {
    return (
      <main className="centered">
        <ConnectionForm onConnect={connect} />
      </main>
    );
  }

  return (
    <div className="app">
      <header className="top-bar">
        <strong>Baseveo Studio</strong>
        <nav aria-label="Pages">
          {pages.map((entry) => (
            <button
              key={entry.name}
              type="button"
              aria-current={entry.name === page ? 'page' : undefined}
              onClick={() => {
                setPage(entry.name);
              }}
            >
              {entry.label}
            </button>
          ))}
        </nav>
        <span className="project">
          {connection.url} · {connection.schema}
        </span>
        <button type="button" onClick={disconnect}>
          Se déconnecter
        </button>
      </header>
      <main>
        {page === 'tables' && <TablesPage client={client} schema={connection.schema} />}
        {page === 'sql' && <SqlEditor client={client} />}
        {page === 'users' && <UsersPage client={client} />}
        {page === 'files' && <FilesPage client={client} />}
      </main>
    </div>
  );
}
