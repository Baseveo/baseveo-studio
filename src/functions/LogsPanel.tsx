import { useCallback, useEffect, useState } from 'react';

import { errorMessage } from '../api/client';
import type { Execution, FunctionsApi } from '../api/functions';

/** Records per page. */
export const recordsPerPage = 50;

/** How often new calls are looked for while the page is visible. */
const refreshMilliseconds = 3000;

interface LogsPanelProps {
  readonly client: FunctionsApi;
  readonly name: string;
}

/** The recorded calls of a function, with the output of the one that is opened. */
export function LogsPanel({ client, name }: LogsPanelProps) {
  const [status, setStatus] = useState('');
  const [records, setRecords] = useState<Execution[] | null>(null);
  const [more, setMore] = useState(false);
  const [opened, setOpened] = useState<Execution | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (before?: string) => {
      try {
        const page = await client.executions({
          function: name,
          status,
          limit: recordsPerPage,
          before,
        });
        setRecords((previous) => (before === undefined ? page : [...(previous ?? []), ...page]));
        setMore(page.length === recordsPerPage);
        setError(null);
      } catch (caught) {
        setError(errorMessage(caught));
      }
    },
    [client, name, status],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Once older pages are shown, refreshing would take them away: the button does it on demand.
  const followed = (records?.length ?? 0) <= recordsPerPage;
  useEffect(() => {
    if (!followed) {
      return;
    }
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    }, refreshMilliseconds);
    return () => {
      clearInterval(timer);
    };
  }, [followed, load]);

  async function open(id: string) {
    if (opened?.id === id) {
      setOpened(null);
      return;
    }
    try {
      setOpened(await client.execution(id));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div>
      <div className="actions function-filters">
        <label>
          Status
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setOpened(null);
            }}
          >
            <option value="">all</option>
            {['failed', 'succeeded', 'running', 'queued'].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {error !== null && <p role="alert">{error}</p>}
      {records === null ? (
        error === null && <p>Loading the calls…</p>
      ) : records.length === 0 ? (
        <p>No recorded call.</p>
      ) : (
        <div className="grid">
          <table>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Trigger</th>
                <th scope="col">Result</th>
                <th scope="col">Version</th>
                <th scope="col">Duration</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td>{new Date(record.created_at).toLocaleString('en-US')}</td>
                  <td>{record.trigger}</td>
                  <td>
                    {record.status}
                    {record.error !== null && ` (${record.error})`}
                    {record.response_status !== null && ` ${String(record.response_status)}`}
                  </td>
                  <td>{record.version ?? ''}</td>
                  <td>{milliseconds(record.duration_ms)}</td>
                  <td className="actions">
                    <button
                      type="button"
                      aria-expanded={opened?.id === record.id}
                      onClick={() => void open(record.id)}
                    >
                      {opened?.id === record.id ? 'Hide' : 'Output'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {opened !== null && <Record record={opened} />}
      {more && (
        <div className="pages">
          <button type="button" onClick={() => void load(records?.at(-1)?.id)}>
            Older calls
          </button>
        </div>
      )}
      <p className="muted">
        Requests are recorded when they fail or write something with console; calls in the
        background, schedules and events always. Records are kept 7 days.
      </p>
    </div>
  );
}

function Record({ record }: { readonly record: Execution }) {
  const facts = [
    record.request_id !== null && `request ${record.request_id}`,
    record.user_id !== null && `user ${record.user_id}`,
    record.cold === true && 'cold start',
    record.waited_ms !== null && `waited ${milliseconds(record.waited_ms)}`,
    record.cpu_ms !== null && `CPU ${milliseconds(record.cpu_ms)}`,
    record.memory_bytes !== null &&
      `memory ${String(Math.round(record.memory_bytes / 2 ** 20))} MiB`,
  ].filter((fact) => fact !== false);
  return (
    <figure className="result" aria-label={`Call ${record.id}`}>
      <figcaption>{facts.join(' · ')}</figcaption>
      <pre className="function-output">
        {record.output === undefined || record.output === '' ? 'It wrote nothing.' : record.output}
      </pre>
    </figure>
  );
}

function milliseconds(value: number | null): string {
  return value === null ? '' : `${value.toFixed(value < 10 ? 1 : 0)} ms`;
}
