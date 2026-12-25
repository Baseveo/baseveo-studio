import { useState } from 'react';

import { errorMessage } from '../api/client';
import type { EdgeFunction, FunctionsApi } from '../api/functions';
import { CodePanel } from './CodePanel';
import { LogsPanel } from './LogsPanel';
import { SecretsPanel } from './SecretsPanel';
import { TryPanel } from './TryPanel';
import { VersionsPanel } from './VersionsPanel';

const tabs = ['Code', 'Versions', 'Secrets', 'Logs', 'Try'] as const;
type Tab = (typeof tabs)[number];

const accessMeanings: Readonly<Record<string, string>> = {
  user: 'signed-in users can call it',
  key: 'anyone with the API key can call it',
  public: 'anyone can call it, so its code must check who does',
};

interface FunctionDetailProps {
  readonly client: FunctionsApi;
  readonly edgeFunction: EdgeFunction;
  /** Reads the functions again after a change. */
  readonly onChange: () => Promise<void>;
  readonly onDeleted: () => void;
}

/** One function: its state, and a tab for each thing to do with it. */
export function FunctionDetail({ client, edgeFunction, onChange, onDeleted }: FunctionDetailProps) {
  const { name, enabled, active_version: active, settings } = edgeFunction;
  const [tab, setTab] = useState<Tab>(active === null ? 'Secrets' : 'Code');
  // The version whose code is shown; null follows the active one.
  const [shown, setShown] = useState<number | null>(null);
  const [pending, setPending] = useState<'disable' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(change: () => Promise<void>, after: () => void | Promise<void>) {
    setPending(null);
    try {
      await change();
      setError(null);
      await after();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const schedules = settings?.schedules ?? [];
  return (
    <section aria-label={`Function ${name}`}>
      <header className="table-header">
        <h2>{name}</h2>
        <span className={`badge ${enabled && active !== null ? 'on' : 'off'}`}>
          {active === null ? 'not deployed' : enabled ? `version ${String(active)}` : 'disabled'}
        </span>
        <div className="actions">
          {pending === 'disable' && (
            <button
              type="button"
              className="danger"
              onClick={() => void run(() => client.setEnabled(name, false), onChange)}
            >
              Confirm: refuse its calls
            </button>
          )}
          {pending === 'delete' && (
            <button
              type="button"
              className="danger"
              onClick={() => void run(() => client.remove(name), onDeleted)}
            >
              Confirm: delete its versions, secrets and records
            </button>
          )}
          {pending !== null ? (
            <button
              type="button"
              onClick={() => {
                setPending(null);
              }}
            >
              Keep
            </button>
          ) : (
            <>
              {enabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setPending('disable');
                  }}
                >
                  Disable
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void run(() => client.setEnabled(name, true), onChange)}
                >
                  Enable
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPending('delete');
                }}
              >
                Delete
              </button>
            </>
          )}
        </div>
      </header>
      <p>
        <code>/functions/v1/{name}</code>
        {settings !== null && (
          <>
            {' · '}access <strong>{settings.access}</strong>
            {settings.access in accessMeanings && `: ${accessMeanings[settings.access] ?? ''}`}
          </>
        )}
      </p>
      {schedules.length > 0 && (
        <ul className="function-schedules" aria-label="Schedules">
          {schedules.map((schedule, index) => (
            <li key={index}>
              Runs at <code>{schedule.cron}</code> {schedule.timezone ?? 'UTC'}{' '}
              {schedule.path !== undefined && <code>{schedule.path}</code>}
            </li>
          ))}
        </ul>
      )}
      {error !== null && <p role="alert">{error}</p>}

      <nav className="function-tabs" aria-label={`Parts of ${name}`}>
        {tabs.map((candidate) => (
          <button
            key={candidate}
            type="button"
            aria-current={candidate === tab ? 'true' : undefined}
            onClick={() => {
              setTab(candidate);
              setShown(null);
            }}
          >
            {candidate}
          </button>
        ))}
      </nav>
      {(tab === 'Code' || tab === 'Versions' || tab === 'Try') && active === null ? (
        <p>This function has secrets and no version yet: deploy it with the CLI.</p>
      ) : tab === 'Code' && active !== null ? (
        <CodePanel
          key={shown ?? active}
          client={client}
          name={name}
          version={shown ?? active}
          active={active}
          onDeployed={onChange}
        />
      ) : tab === 'Versions' && active !== null ? (
        <VersionsPanel
          client={client}
          name={name}
          active={active}
          onActivated={onChange}
          onShowCode={(version) => {
            setShown(version);
            setTab('Code');
          }}
        />
      ) : tab === 'Secrets' ? (
        <SecretsPanel client={client} name={name} />
      ) : tab === 'Logs' ? (
        <LogsPanel client={client} name={name} />
      ) : (
        <TryPanel client={client} name={name} />
      )}
    </section>
  );
}
