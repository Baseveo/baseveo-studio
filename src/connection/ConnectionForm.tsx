import { useState, type SubmitEvent } from 'react';

import { connectionSchema, type Connection } from './connection';

interface ConnectionFormProps {
  /** Tries the connection; resolves to an error message, or null once connected. */
  readonly onConnect: (connection: Connection) => Promise<string | null>;
}

/** Asks for the project's API URL and service_role key. */
export function ConnectionForm({ onConnect }: ConnectionFormProps) {
  const [url, setURL] = useState('http://127.0.0.1:54400');
  const [serviceKey, setServiceKey] = useState('');
  const [schema, setSchema] = useState('public');
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = connectionSchema.safeParse({
      url: url.trim(),
      serviceKey: serviceKey.trim(),
      schema: schema.trim(),
    });
    if (!parsed.success) {
      setError('Enter an http(s) URL, the service_role key and the schema.');
      return;
    }
    setConnecting(true);
    setError(await onConnect(parsed.data));
    setConnecting(false);
  }

  return (
    <form className="connection" onSubmit={(event) => void submit(event)}>
      <h1>Baseveo Studio</h1>
      <p>
        Connect to a project with its <code>service_role</code> key. It stays in this tab and is
        gone once the tab closes.
      </p>
      <label>
        API URL
        <input
          value={url}
          onChange={(event) => {
            setURL(event.target.value);
          }}
          required
        />
      </label>
      <label>
        service_role key
        <input
          type="password"
          autoComplete="off"
          value={serviceKey}
          onChange={(event) => {
            setServiceKey(event.target.value);
          }}
          required
        />
      </label>
      <label>
        Exposed schema
        <input
          value={schema}
          onChange={(event) => {
            setSchema(event.target.value);
          }}
          required
        />
      </label>
      {error !== null && <p role="alert">{error}</p>}
      <button type="submit" disabled={connecting}>
        {connecting ? 'Connecting…' : 'Sign in'}
      </button>
    </form>
  );
}
