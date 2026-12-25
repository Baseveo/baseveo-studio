import { useEffect, useState, type SubmitEvent } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { ReferentialAction, Table } from '../api/schemas';
import type { ForeignKeyDraft } from '../database/tableSql';

const actions = [
  'no action',
  'restrict',
  'cascade',
  'set null',
  'set default',
] as const satisfies readonly ReferentialAction[];

interface ForeignKeyFormProps {
  readonly client: ApiClient;
  readonly schema: string;
  readonly table: Table;
  readonly onReview: (name: string, draft: ForeignKeyDraft) => void;
}

/** Form of a reference to the key of another table, of this schema or another. */
export function ForeignKeyForm({ client, schema, table, onReview }: ForeignKeyFormProps) {
  const [name, setName] = useState('');
  const [schemas, setSchemas] = useState<readonly string[]>([schema]);
  const [referencedSchema, setReferencedSchema] = useState(schema);
  const [tables, setTables] = useState<readonly Table[]>([]);
  const [referencedTable, setReferencedTable] = useState('');
  const [pairs, setPairs] = useState([{ column: '', referenced: '' }]);
  const [onDelete, setOnDelete] = useState<ReferentialAction>('no action');
  const [onUpdate, setOnUpdate] = useState<ReferentialAction>('no action');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    Promise.all([client.listSchemas(), client.listTables(referencedSchema)]).then(
      ([listedSchemas, listedTables]) => {
        if (current) {
          setSchemas(listedSchemas);
          setTables(listedTables.filter(({ kind }) => kind === 'table'));
          setError(null);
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
  }, [client, referencedSchema]);

  const target = tables.find((candidate) => candidate.name === referencedTable);

  function changePair(index: number, change: Partial<(typeof pairs)[number]>) {
    setPairs(pairs.map((pair, place) => (place === index ? { ...pair, ...change } : pair)));
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      target === undefined ||
      pairs.some((pair) => pair.column === '' || pair.referenced === '')
    ) {
      setError('Choose the table and the columns.');
      return;
    }
    setError(null);
    onReview(name, {
      columns: pairs.map((pair) => pair.column),
      referencedSchema,
      referencedTable: target.name,
      referencedColumns: pairs.map((pair) => pair.referenced),
      onDelete,
      onUpdate,
    });
  }

  return (
    <form className="structure-form" aria-label="New foreign key" onSubmit={submit}>
      <NameField name={name} onChange={setName} />
      <Choice
        label="Referenced schema"
        value={referencedSchema}
        options={schemas}
        onChange={(chosen) => {
          setReferencedSchema(chosen);
          setTables([]);
          setReferencedTable('');
          setPairs([{ column: '', referenced: '' }]);
        }}
      />
      <Choice
        label="Referenced table"
        value={referencedTable}
        options={['', ...tables.map((candidate) => candidate.name)]}
        onChange={(chosen) => {
          setReferencedTable(chosen);
          const key = tables.find((candidate) => candidate.name === chosen)?.primary_key ?? [];
          // Most references name the primary key.
          setPairs(
            key.length === 0
              ? [{ column: '', referenced: '' }]
              : key.map((referenced, index) => ({
                  column: pairs[index]?.column ?? '',
                  referenced,
                })),
          );
        }}
      />
      {pairs.map((pair, index) => (
        <div key={index} className="column-fields">
          <Choice
            label="Column"
            value={pair.column}
            options={['', ...table.columns.map((column) => column.name)]}
            onChange={(column) => {
              changePair(index, { column });
            }}
          />
          <Choice
            label="References"
            value={pair.referenced}
            options={['', ...(target?.columns ?? []).map((column) => column.name)]}
            onChange={(referenced) => {
              changePair(index, { referenced });
            }}
          />
          {pairs.length > 1 && (
            <button
              type="button"
              aria-label={`Remove pair ${String(index + 1)}`}
              onClick={() => {
                setPairs(pairs.filter((_pair, place) => place !== index));
              }}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => {
          setPairs([...pairs, { column: '', referenced: '' }]);
        }}
      >
        Add a pair of columns
      </button>
      <Choice label="On delete" value={onDelete} options={actions} onChange={setOnDelete} />
      <Choice label="On update" value={onUpdate} options={actions} onChange={setOnUpdate} />
      {error !== null && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="submit">Review</button>
      </div>
    </form>
  );
}

interface NameFieldProps {
  readonly name: string;
  readonly onChange: (name: string) => void;
}

/** The name of a constraint, which Postgres chooses when it is empty. */
export function NameField({ name, onChange }: NameFieldProps) {
  return (
    <label>
      Constraint name
      <input
        value={name}
        placeholder="chosen by Postgres"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </label>
  );
}

interface ChoiceProps<Option extends string> {
  readonly label: string;
  readonly value: Option;
  readonly options: readonly Option[];
  readonly onChange: (option: Option) => void;
}

function Choice<Option extends string>({ label, value, options, onChange }: ChoiceProps<Option>) {
  return (
    <label>
      {label}
      <select
        value={value}
        onChange={(event) => {
          const chosen = options.find((option) => option === event.target.value);
          if (chosen !== undefined) {
            onChange(chosen);
          }
        }}
      >
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}
