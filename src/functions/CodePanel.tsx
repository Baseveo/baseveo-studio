import { useEffect, useState } from 'react';

import { errorMessage } from '../api/client';
import type { FunctionsApi, FunctionSource } from '../api/functions';
import { FunctionEditor } from './FunctionEditor';
import { entryOf, importsNothing, settingsText } from './sourceFiles';

interface CodePanelProps {
  readonly client: FunctionsApi;
  readonly name: string;
  readonly version: number;
  readonly active: number;
  readonly onDeployed: () => Promise<void>;
}

/** The files of a version. The active one can be edited when it imports nothing. */
export function CodePanel({ client, name, version, active, onDeployed }: CodePanelProps) {
  const [source, setSource] = useState<FunctionSource | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    client.source(name, version).then(
      (read) => {
        if (current) {
          setSource(read);
        }
      },
      (caught: unknown) => {
        if (current) {
          setError(errorMessage(caught));
        }
      },
    );
    return () => {
      current = false;
    };
  }, [client, name, version]);

  if (source === null) {
    return error === null ? <p>Loading the code…</p> : <p role="alert">{error}</p>;
  }
  const entry = entryOf(name, source);
  const code = entry === null ? '' : (source.sources?.[entry] ?? '');
  const assets = Object.keys(source.assets ?? {});
  const editable = version === active && entry !== null && importsNothing(entry, code);
  const command = `baseveo functions download ${name} --remote`;
  return (
    <div>
      {version !== active && (
        <p className="warning">Version {version}, which is not the active one.</p>
      )}
      {editable ? (
        <>
          <p className="muted">
            If this function is in a repository, bring your change back there:{' '}
            <code>{command}</code>
          </p>
          <FunctionEditor
            client={client}
            name={name}
            entry={entry}
            initialCode={code}
            initialSettings={settingsText(name, source)}
            source={source}
            against={active}
            onDeployed={onDeployed}
          />
        </>
      ) : (
        <>
          {version === active && (
            <p className="muted">
              This function imports other files or packages, which the CLI bundles: edit it with{' '}
              <code>{command}</code>, then <code>baseveo functions deploy {name} --remote</code>.
            </p>
          )}
          <SourceFiles files={source.sources ?? {}} first={entry} />
        </>
      )}
      {assets.length > 0 && (
        <p>
          Files it reads:{' '}
          {assets.map((path) => (
            <code key={path}>./assets/{path} </code>
          ))}
        </p>
      )}
    </div>
  );
}

function SourceFiles({
  files,
  first,
}: {
  readonly files: Readonly<Record<string, string>>;
  readonly first: string | null;
}) {
  const paths = Object.keys(files).sort();
  const [path, setPath] = useState(first ?? paths[0] ?? '');
  if (paths.length === 0) {
    return <p>This version was uploaded without its sources.</p>;
  }
  return (
    <div className="function-editor">
      <label>
        File
        <select
          value={path}
          onChange={(event) => {
            setPath(event.target.value);
          }}
        >
          {paths.map((candidate) => (
            <option key={candidate}>{candidate}</option>
          ))}
        </select>
      </label>
      <pre className="function-output" aria-label={path}>
        {files[path]}
      </pre>
    </div>
  );
}
