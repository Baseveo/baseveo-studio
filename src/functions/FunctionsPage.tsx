import { useCallback, useEffect, useState } from 'react';

import { ApiError, errorMessage } from '../api/client';
import type { EdgeFunction, FunctionsApi } from '../api/functions';
import { FunctionDetail } from './FunctionDetail';
import { NewFunction } from './NewFunction';

interface FunctionsPageProps {
  readonly client: FunctionsApi;
  readonly selectedName: string | null;
  readonly onSelect: (name: string | null) => void;
}

/** The edge functions of the project beside the selected one. */
export function FunctionsPage({ client, selectedName, onSelect }: FunctionsPageProps) {
  const [functions, setFunctions] = useState<EdgeFunction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setFunctions(await client.list());
      setError(null);
      setDisabled(false);
    } catch (caught) {
      // What was read before stays on the screen, with the error.
      setDisabled(caught instanceof ApiError && caught.code === 'service_disabled');
      setError(errorMessage(caught));
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  if (disabled) {
    return (
      <section aria-label="Functions">
        <h2>Functions</h2>
        <p>This project does not run edge functions.</p>
        <p>
          On your machine, create one with <code>baseveo functions new hello</code>, then run{' '}
          <code>baseveo start</code> again. On a server, add the overlay of edge functions: the
          README of baseveo-infra has the steps.
        </p>
      </section>
    );
  }
  if (functions === null) {
    return error === null ? <p>Loading functions…</p> : <p role="alert">{error}</p>;
  }
  const selected = functions.find((candidate) => candidate.name === selectedName);
  return (
    <div className="tables-page">
      <aside>
        <h2>Functions</h2>
        <ul>
          {functions.map((candidate) => (
            <li key={candidate.name}>
              <button
                type="button"
                aria-current={!creating && candidate.name === selectedName ? 'true' : undefined}
                onClick={() => {
                  setCreating(false);
                  onSelect(candidate.name);
                }}
              >
                {candidate.name} {!candidate.enabled && <small>disabled</small>}
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            setCreating(true);
          }}
        >
          New function
        </button>
      </aside>
      <div>
        {error !== null && <p role="alert">{error}</p>}
        {creating ? (
          <NewFunction
            client={client}
            onCreated={(name) => {
              setCreating(false);
              onSelect(name);
              void load();
            }}
            onCancel={() => {
              setCreating(false);
            }}
          />
        ) : selected !== undefined ? (
          <FunctionDetail
            key={selected.name}
            client={client}
            edgeFunction={selected}
            onChange={load}
            onDeleted={() => {
              onSelect(null);
              void load();
            }}
          />
        ) : selectedName !== null ? (
          <p role="alert">There is no function {selectedName}.</p>
        ) : functions.length === 0 ? (
          <p>
            No function yet. Write one here, or with the CLI: <code>baseveo functions new</code>.
          </p>
        ) : (
          <p>Choose a function.</p>
        )}
      </div>
    </div>
  );
}
