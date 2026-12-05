import { useState, type KeyboardEvent } from 'react';

import { ApiError, errorMessage, type ApiClient } from '../api/client';
import type { QueryResult } from '../api/schemas';

interface SqlEditorProps {
  readonly client: ApiClient;
}

interface Failure {
  readonly message: string;
  /** Line and column of the error in the script, when Postgres gave a position. */
  readonly location: string | null;
}

/** Runs SQL scripts as the database owner and shows the result of each statement. */
export function SqlEditor({ client }: SqlEditorProps) {
  const [script, setScript] = useState('');
  const [results, setResults] = useState<QueryResult[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [running, setRunning] = useState(false);

  async function run() {
    if (script.trim() === '' || running) {
      return;
    }
    setRunning(true);
    try {
      setResults(await client.runQuery(script));
      setFailure(null);
    } catch (caught) {
      setResults([]);
      const position = caught instanceof ApiError ? caught.position : undefined;
      setFailure({
        message: errorMessage(caught),
        location: position === undefined ? null : locate(script, position),
      });
    }
    setRunning(false);
  }

  function runOnShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void run();
    }
  }

  return (
    <section aria-label="Éditeur SQL" className="sql-editor">
      <p className="warning">
        Le SQL s&apos;exécute avec le propriétaire de la base : il contourne la RLS et peut tout
        modifier. Un script s&apos;exécute dans une transaction, sauf s&apos;il contient ses propres
        BEGIN et COMMIT.
      </p>
      <label>
        Script SQL
        <textarea
          value={script}
          spellCheck={false}
          rows={10}
          onChange={(event) => {
            setScript(event.target.value);
          }}
          onKeyDown={runOnShortcut}
        />
      </label>
      <button type="button" onClick={() => void run()} disabled={running || script.trim() === ''}>
        {running ? 'Exécution…' : 'Exécuter (Ctrl+Entrée)'}
      </button>

      {failure !== null && (
        <p role="alert">
          {failure.location !== null && <strong>{failure.location} : </strong>}
          {failure.message}
        </p>
      )}

      {results.map((result, index) => (
        <ResultTable key={index} result={result} />
      ))}
    </section>
  );
}

function ResultTable({ result }: { readonly result: QueryResult }) {
  return (
    <figure className="result">
      <figcaption>
        {result.command}
        {result.truncated &&
          ` (seules les ${String(result.rows.length)} premières lignes sont affichées)`}
      </figcaption>
      {result.columns.length > 0 && (
        <div className="grid">
          <table>
            <thead>
              <tr>
                {result.columns.map((column, index) => (
                  <th key={index} scope="col">
                    {column.name} <small>{column.type}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((value, columnIndex) => (
                    <td key={columnIndex} className={value === null ? 'null' : undefined}>
                      {value ?? 'NULL'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}

/** "ligne 2, colonne 5" for a 1-based character position in script. */
export function locate(script: string, position: number): string {
  const before = script.slice(0, Math.max(0, position - 1)).split('\n');
  const line = before.length;
  const column = (before[before.length - 1]?.length ?? 0) + 1;
  return `ligne ${String(line)}, colonne ${String(column)}`;
}
