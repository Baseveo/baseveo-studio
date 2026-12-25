import { useState } from 'react';

import { ApiError, errorMessage } from '../api/client';
import type { FunctionsApi, FunctionSource } from '../api/functions';
import { importsNothing, parseSettings, uploadOf } from './sourceFiles';

interface FunctionEditorProps {
  readonly client: FunctionsApi;
  readonly name: string;
  /** Path of the file that is edited, such as hello/index.ts. */
  readonly entry: string;
  readonly initialCode: string;
  readonly initialSettings: string;
  /** What was deployed, whose other files are kept; null for a new function. */
  readonly source: FunctionSource | null;
  /** The version that the change replaces; 0 for a new function. */
  readonly against: number;
  readonly onDeployed: (version: number) => void | Promise<void>;
}

/** Edits a function that imports nothing, and deploys it after a confirmation. */
export function FunctionEditor({
  client,
  name,
  entry,
  initialCode,
  initialSettings,
  source,
  against,
  onDeployed,
}: FunctionEditorProps) {
  const [code, setCode] = useState(initialCode);
  const [settings, setSettings] = useState(initialSettings);
  const [confirming, setConfirming] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const values = parseSettings(settings);
  const problem = !importsNothing(entry, code)
    ? 'Studio deploys a function as it is written: with an import, deploy it with the CLI.'
    : values === null
      ? 'The settings are not a JSON object.'
      : null;
  const unchanged = source !== null && code === initialCode && settings === initialSettings;

  async function deploy() {
    if (values === null) {
      return;
    }
    setConfirming(false);
    setDeploying(true);
    try {
      const upload = uploadOf(name, entry, code, { text: settings, values }, source);
      const version = await client.deploy(name, upload, against);
      setError(null);
      await onDeployed(version);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === 'version_conflict'
          ? 'Someone else deployed this function in the meantime, and nothing changed. Copy your code, then open the function again.'
          : errorMessage(caught),
      );
    }
    setDeploying(false);
  }

  return (
    <div className="function-editor">
      <label>
        {entry}
        <textarea
          value={code}
          spellCheck={false}
          rows={18}
          onChange={(event) => {
            setCode(event.target.value);
            setConfirming(false);
          }}
        />
      </label>
      <label>
        Settings (function.json)
        <textarea
          value={settings}
          spellCheck={false}
          rows={5}
          onChange={(event) => {
            setSettings(event.target.value);
            setConfirming(false);
          }}
        />
      </label>
      {problem !== null && <p className="warning">{problem}</p>}
      {error !== null && (
        <pre role="alert" className="function-output">
          {error}
        </pre>
      )}
      {confirming && values?.access === 'public' && (
        <p className="warning">
          Anyone will be able to call this function: its code must check who does, for example with
          the signature of a webhook.
        </p>
      )}
      <div className="actions">
        {confirming ? (
          <>
            <button type="button" className="danger" onClick={() => void deploy()}>
              {against === 0 ? 'Confirm: deploy' : `Confirm: replace version ${String(against)}`}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Keep editing
            </button>
          </>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={deploying || unchanged || problem !== null}
            onClick={() => {
              setConfirming(true);
            }}
          >
            {deploying ? 'Deploying…' : 'Deploy'}
          </button>
        )}
      </div>
    </div>
  );
}
