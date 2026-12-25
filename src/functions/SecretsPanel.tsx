import { useCallback, useEffect, useState, type SubmitEvent } from 'react';

import { errorMessage } from '../api/client';
import type { FunctionsApi, FunctionSecret } from '../api/functions';

interface SecretsPanelProps {
  readonly client: FunctionsApi;
  readonly name: string;
}

/** The names of a function's secrets. Values are written, and never read again. */
export function SecretsPanel({ client, name }: SecretsPanelProps) {
  const [secrets, setSecrets] = useState<FunctionSecret[] | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setSecrets(await client.secrets(name));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [client, name]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(changes: Readonly<Record<string, string | null>>) {
    setPendingDelete(null);
    setSaving(true);
    try {
      setSecrets(await client.changeSecrets(name, changes));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
    setSaving(false);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const [key, value] = [data.get('key'), data.get('value')];
    // The value is in the form only, never in the state of the page, and leaves it here.
    const field = form.elements.namedItem('value');
    if (field instanceof HTMLTextAreaElement) {
      field.value = '';
    }
    if (typeof key === 'string' && typeof value === 'string') {
      // A form gives line breaks as CRLF; a key in PEM or a JSON text expects LF.
      void change({ [key]: value.replaceAll('\r\n', '\n') });
    }
  }

  return (
    <div>
      {error !== null && <p role="alert">{error}</p>}
      {secrets === null ? (
        error === null && <p>Loading the secrets…</p>
      ) : secrets.length === 0 ? (
        <p>This function has no secret.</p>
      ) : (
        <div className="grid">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Fingerprint</th>
                <th scope="col">Updated</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {secrets.map((secret) => (
                <tr key={secret.name}>
                  <td>{secret.name}</td>
                  <td>{secret.fingerprint}</td>
                  <td>{new Date(secret.updated_at).toLocaleString('en-US')}</td>
                  <td className="actions">
                    {pendingDelete === secret.name ? (
                      <>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => void change({ [secret.name]: null })}
                        >
                          Confirm removal
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingDelete(null);
                          }}
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPendingDelete(secret.name);
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form className="bucket-form" aria-label="Set a secret" onSubmit={submit}>
        <label>
          Name
          <input name="key" required autoComplete="off" placeholder="STRIPE_KEY" />
        </label>
        <label>
          Value
          <textarea name="value" required rows={3} autoComplete="off" spellCheck={false} />
        </label>
        <p className="muted">
          Encrypted, and never shown again. A secret of the same name is replaced. The next calls
          use the new value; the code reads it with <code>Deno.env.get</code>.
        </p>
        <div className="actions">
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save the secret'}
          </button>
        </div>
      </form>
    </div>
  );
}
