import { useState, type SubmitEvent } from 'react';

import type { ApiClient } from '../api/client';
import { createTableSql, type NewColumnDraft, type TableDraft } from '../database/tableSql';
import { ColumnFields, emptyColumn, Flag } from './ColumnFields';
import { SidePanel } from './SidePanel';
import { SqlReview, type Review } from './SqlReview';

interface TableCreateProps {
  readonly client: ApiClient;
  readonly schema: string;
  /** The screen where policies are written, and how to go there. */
  readonly policiesHref: string;
  readonly onOpenPolicies: () => void;
  /** Hears that the table exists; resolves to what then went wrong, or null. */
  readonly onCreated: (name: string) => Promise<string | null>;
  readonly onClose: () => void;
}

const initialDraft: TableDraft = {
  name: '',
  columns: [
    {
      ...emptyColumn,
      name: 'id',
      type: 'bigint',
      nullable: false,
      identity: true,
      primaryKey: true,
    },
    {
      ...emptyColumn,
      name: 'created_at',
      type: 'timestamptz',
      default: 'now()',
    },
  ],
  rowLevelSecurity: true,
  realtime: false,
};

/** Form of a new table, and the SQL that creates it. */
export function TableCreate({
  client,
  schema,
  policiesHref,
  onOpenPolicies,
  onCreated,
  onClose,
}: TableCreateProps) {
  const [draft, setDraft] = useState(initialDraft);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);

  function changeColumn(index: number, column: NewColumnDraft) {
    setDraft({
      ...draft,
      columns: draft.columns.map((current, place) => (place === index ? column : current)),
    });
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.name === '') {
      setError('Give the table a name.');
    } else if (draft.columns.some((column) => column.name === '' || column.type.trim() === '')) {
      setError('Give every column a name and a type.');
    } else {
      setError(null);
      setReview({ title: `Create ${draft.name}`, sql: createTableSql(schema, draft) });
    }
  }

  return (
    <SidePanel title="New table" wide onClose={onClose}>
      {review !== null ? (
        <SqlReview
          client={client}
          tableName={draft.name}
          review={review}
          onDone={() => onCreated(draft.name)}
          onBack={() => {
            setReview(null);
          }}
        />
      ) : (
        <form className="structure-form" aria-label="New table" onSubmit={submit}>
          <label>
            Table name
            <input
              value={draft.name}
              onChange={(event) => {
                setDraft({ ...draft, name: event.target.value });
              }}
            />
          </label>
          {draft.columns.map((column, index) => (
            <fieldset key={index} className="column-fields">
              <legend>Column {index + 1}</legend>
              <ColumnFields
                draft={column}
                identity={column.identity}
                onChange={(next) => {
                  changeColumn(index, next);
                }}
              />
              <Flag
                label="Primary key"
                checked={column.primaryKey}
                onChange={(primaryKey) => {
                  changeColumn(index, { ...column, primaryKey });
                }}
              />
              <Flag
                label="Unique"
                checked={column.unique}
                onChange={(unique) => {
                  changeColumn(index, { ...column, unique });
                }}
              />
              <Flag
                label="Numbered by Postgres (identity)"
                checked={column.identity}
                onChange={(identity) => {
                  changeColumn(index, { ...column, identity });
                }}
              />
              <button
                type="button"
                aria-label={`Remove column ${String(index + 1)}`}
                onClick={() => {
                  setDraft({
                    ...draft,
                    columns: draft.columns.filter((_column, place) => place !== index),
                  });
                }}
              >
                Remove
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            onClick={() => {
              setDraft({ ...draft, columns: [...draft.columns, emptyColumn] });
            }}
          >
            Add column
          </button>
          {!draft.columns.some((column) => column.primaryKey) && (
            <p className="warning">
              Without a primary key, the rows of this table cannot be edited in Studio.
            </p>
          )}
          <Flag
            label="Row level security"
            checked={draft.rowLevelSecurity}
            onChange={(rowLevelSecurity) => {
              setDraft({ ...draft, rowLevelSecurity });
            }}
          />
          {draft.rowLevelSecurity ? (
            <p>
              The table starts without a policy: the API returns none of its rows to the anon and
              authenticated keys until you write one in{' '}
              <a
                href={policiesHref}
                onClick={(event) => {
                  event.preventDefault();
                  onOpenPolicies();
                }}
              >
                Policies
              </a>
              .
            </p>
          ) : (
            <p className="warning">
              Without row level security, any key with privileges on this table sees and changes all
              its rows.
            </p>
          )}
          <Flag
            label="Realtime broadcasts its changes"
            checked={draft.realtime}
            onChange={(realtime) => {
              setDraft({ ...draft, realtime });
            }}
          />
          {error !== null && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="submit">Review</button>
          </div>
        </form>
      )}
    </SidePanel>
  );
}
