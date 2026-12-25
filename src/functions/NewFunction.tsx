import { useState } from 'react';

import type { FunctionsApi } from '../api/functions';
import { FunctionEditor } from './FunctionEditor';
import { functionName, newFunctionCode } from './sourceFiles';

interface NewFunctionProps {
  readonly client: FunctionsApi;
  readonly onCreated: (name: string) => void;
  readonly onCancel: () => void;
}

/** Writes and deploys a first version. */
export function NewFunction({ client, onCreated, onCancel }: NewFunctionProps) {
  const [name, setName] = useState('');
  const valid = functionName.test(name);
  return (
    <section aria-label="New function">
      <header className="table-header">
        <h2>New function</h2>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </header>
      <div className="function-editor">
        <label>
          Name
          <input
            value={name}
            autoComplete="off"
            placeholder="send-email"
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </label>
        {name !== '' && !valid && (
          <p className="warning">
            A name starts with a letter, then has lowercase letters, digits and hyphens.
          </p>
        )}
      </div>
      {valid && (
        <FunctionEditor
          client={client}
          name={name}
          entry={`${name}/index.ts`}
          initialCode={newFunctionCode}
          initialSettings={'{ "access": "user" }'}
          source={null}
          against={0}
          onDeployed={() => {
            onCreated(name);
          }}
        />
      )}
    </section>
  );
}
