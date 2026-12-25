import { useEffect, useRef, useState, type SubmitEvent } from 'react';

import { errorMessage } from '../api/client';
import type { FunctionsApi, TryAnswer } from '../api/functions';

const longestShown = 100_000;

interface TryPanelProps {
  readonly client: FunctionsApi;
  readonly name: string;
}

/** Calls the function and shows its answer as text, whatever its type. */
export function TryPanel({ client, name }: TryPanelProps) {
  const [method, setMethod] = useState('POST');
  const [path, setPath] = useState('');
  const [body, setBody] = useState('{}');
  const [answer, setAnswer] = useState<(TryAnswer & { readonly milliseconds: number }) | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [calling, setCalling] = useState(false);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      inFlight.current?.abort();
    },
    [],
  );

  async function call(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const controller = new AbortController();
    inFlight.current = controller;
    setCalling(true);
    setAnswer(null);
    setError(null);
    const start = performance.now();
    try {
      const received = await client.call(name, { method, path, body }, controller.signal);
      setAnswer({ ...received, milliseconds: performance.now() - start });
    } catch (caught) {
      setError(controller.signal.aborted ? 'Cancelled.' : errorMessage(caught));
    }
    setCalling(false);
  }

  return (
    <div>
      <p className="muted">
        This is a real call, with the service_role key: it passes the access rule, and{' '}
        <code>context.user</code> is null.
      </p>
      <form className="function-editor" aria-label="Try" onSubmit={(event) => void call(event)}>
        <div className="actions">
          <label>
            Method
            <select
              value={method}
              onChange={(event) => {
                setMethod(event.target.value);
              }}
            >
              {['POST', 'GET', 'PUT', 'PATCH', 'DELETE'].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Path and query
            <input
              value={path}
              placeholder="/orders?page=2"
              onChange={(event) => {
                setPath(event.target.value);
              }}
            />
          </label>
        </div>
        {method !== 'GET' && (
          <label>
            Body
            <textarea
              value={body}
              rows={5}
              spellCheck={false}
              onChange={(event) => {
                setBody(event.target.value);
              }}
            />
          </label>
        )}
        <div className="actions">
          <button type="submit" disabled={calling}>
            {calling ? 'Calling…' : 'Call'}
          </button>
          {calling && (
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
      </form>
      {error !== null && <p role="alert">{error}</p>}
      {answer !== null && (
        <figure className="result" aria-label="Answer">
          <figcaption>
            {[
              `HTTP ${String(answer.status)}`,
              `${answer.milliseconds.toFixed(0)} ms`,
              answer.contentType,
              answer.requestId !== null && `request ${answer.requestId}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </figcaption>
          <pre className="function-output">
            {answer.body.slice(0, longestShown)}
            {answer.body.length > longestShown && '\n… cut here'}
          </pre>
        </figure>
      )}
    </div>
  );
}
