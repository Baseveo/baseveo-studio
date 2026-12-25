import { useCallback, useEffect, useState } from 'react';

import { ApiError, errorMessage } from '../api/client';
import type { FunctionsApi, FunctionVersion } from '../api/functions';
import { formatSize } from '../files/formatSize';

interface VersionsPanelProps {
  readonly client: FunctionsApi;
  readonly name: string;
  readonly active: number;
  readonly onActivated: () => Promise<void>;
  readonly onShowCode: (version: number) => void;
}

/** The kept versions of a function: read them, or go back to one. */
export function VersionsPanel({
  client,
  name,
  active,
  onActivated,
  onShowCode,
}: VersionsPanelProps) {
  const [versions, setVersions] = useState<FunctionVersion[] | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setVersions(await client.versions(name));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [client, name]);

  useEffect(() => {
    void load();
  }, [load]);

  async function activate(version: number) {
    setPending(null);
    try {
      await client.activate(name, version, active);
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === 'version_conflict'
          ? 'The active version changed in the meantime, and nothing was done. Look at the list again.'
          : errorMessage(caught),
      );
    }
    await Promise.all([load(), onActivated()]);
  }

  return (
    <div>
      {error !== null && <p role="alert">{error}</p>}
      {versions === null ? (
        error === null && <p>Loading the versions…</p>
      ) : (
        <div className="grid">
          <table>
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Deployed</th>
                <th scope="col">Access</th>
                <th scope="col">Size</th>
                <th scope="col">Digest</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {versions.map(({ version, ...details }) => (
                <tr key={version}>
                  <td>
                    {version} {version === active && <span className="badge on">active</span>}
                  </td>
                  <td>{new Date(details.created_at).toLocaleString('en-US')}</td>
                  <td>{details.settings.access}</td>
                  <td>{formatSize(details.size)}</td>
                  <td>{details.digest.slice(0, 12)}</td>
                  <td className="actions">
                    <button
                      type="button"
                      onClick={() => {
                        onShowCode(version);
                      }}
                    >
                      View code
                    </button>
                    {version !== active &&
                      (pending === version ? (
                        <>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void activate(version)}
                          >
                            Confirm: replace version {active}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPending(null);
                            }}
                          >
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPending(version);
                          }}
                        >
                          Make active
                        </button>
                      ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted">
        The last 10 versions are kept. A version brings back its access and its schedules, and uses
        the secrets of today.
      </p>
    </div>
  );
}
