import { useRef, useState, type KeyboardEvent } from 'react';

import { ApiError, errorMessage, type ApiClient } from '../api/client';
import type { QueryResult } from '../api/schemas';
import { addToHistory, readHistory, writeHistory, type HistoryEntry } from './scriptHistory';

interface SqlEditorProps {
  readonly client: ApiClient;
  /** Where this project's history is kept in storage; see historyKey. */
  readonly historyKey: string;
  /** The browser's localStorage; replaced in tests. */
  readonly storage?: Storage;
  /** The current time; replaced in tests. */
  readonly now?: () => Date;
}

interface Failure {
  readonly message: string;
  /** Line and column of the error in the script, when Postgres gave a position. */
  readonly location: string | null;
}

function firstLine(script: string): string {
  return script.trim().split('\n')[0] ?? '';
}

/** Runs SQL scripts as the database owner and shows the result of each statement. */
export function SqlEditor({
  client,
  historyKey,
  storage = localStorage,
  now = () => new Date(),
}: SqlEditorProps) {
  const [script, setScript] = useState('');
  const [results, setResults] = useState<QueryResult[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>(() => readHistory(storage, historyKey));
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const inFlight = useRef<AbortController | null>(null);

  function saveHistory(next: HistoryEntry[]) {
    setHistory(next);
    try {
      writeHistory(storage, historyKey, next);
      setHistoryError(null);
    } catch {
      setHistoryError('The browser did not let Studio keep the history: it lasts until you leave.');
    }
  }

  async function run() {
    if (script.trim() === '' || inFlight.current !== null) {
      return;
    }
    const controller = new AbortController();
    inFlight.current = controller;
    setRunning(true);
    saveHistory(addToHistory(history, script, now()));
    try {
      setResults(await client.runQuery(script, controller.signal));
      setFailure(null);
    } catch (caught) {
      setResults([]);
      if (controller.signal.aborted) {
        setFailure({
          message:
            'Cancelled. Postgres stopped the script and rolled back what it had not committed.',
          location: null,
        });
      } else {
        const position = caught instanceof ApiError ? caught.position : undefined;
        setFailure({
          message: errorMessage(caught),
          location: position === undefined ? null : locate(script, position),
        });
      }
    }
    inFlight.current = null;
    setRunning(false);
  }

  function runOnShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void run();
    }
  }

  return (
    <div className="sql-page">
      <section aria-label="SQL editor" className="sql-editor">
        <p className="warning">
          SQL runs as the database owner: it bypasses RLS and can change anything. A script runs in
          one transaction, unless it contains its own BEGIN and COMMIT.
        </p>
        <label>
          SQL script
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
        <div className="actions">
          <button
            type="button"
            className="primary"
            onClick={() => void run()}
            disabled={running || script.trim() === ''}
          >
            {running ? 'Running…' : 'Run (Ctrl+Enter)'}
          </button>
          {running && (
            <button
              type="button"
              onClick={() => {
                inFlight.current?.abort();
              }}
            >
              Cancel
            </button>
          )}
        </div>

        {failure !== null && (
          <p role="alert">
            {failure.location !== null && <strong>{failure.location}: </strong>}
            {failure.message}
          </p>
        )}

        {results.map((result, index) => (
          <ResultTable key={index} result={result} />
        ))}
      </section>

      <aside aria-label="History" className="sql-history">
        <h2>History</h2>
        <p className="muted">Kept in this browser only.</p>
        {historyError !== null && <p className="warning">{historyError}</p>}
        {history.length === 0 && <p className="muted">The scripts you run show here.</p>}
        <ul>
          {history.map((entry) => (
            <li key={entry.script}>
              <button
                type="button"
                title={entry.script}
                onClick={() => {
                  setScript(entry.script);
                }}
              >
                <code>{firstLine(entry.script)}</code>
                <small>{new Date(entry.ranAt).toLocaleString()}</small>
              </button>
            </li>
          ))}
        </ul>
        {history.length > 0 &&
          (confirmingClear ? (
            <div className="actions">
              <button
                type="button"
                className="danger"
                onClick={() => {
                  saveHistory([]);
                  setConfirmingClear(false);
                }}
              >
                Confirm clearing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmingClear(false);
                }}
              >
                Keep it
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setConfirmingClear(true);
              }}
            >
              Clear history
            </button>
          ))}
      </aside>
    </div>
  );
}

function ResultTable({ result }: { readonly result: QueryResult }) {
  return (
    <figure className="result">
      <figcaption>
        {result.command}
        {result.truncated && ` (only the first ${String(result.rows.length)} rows are shown)`}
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

/** "line 2, column 5" for a 1-based character position in script. */
export function locate(script: string, position: number): string {
  const before = script.slice(0, Math.max(0, position - 1)).split('\n');
  const line = before.length;
  const column = (before[before.length - 1]?.length ?? 0) + 1;
  return `line ${String(line)}, column ${String(column)}`;
}
