import { useState, type ReactNode, type SubmitEvent } from 'react';

import type { ApiClient } from '../api/client';
import type { Column, Table } from '../api/schemas';
import {
  addCheckSql,
  addColumnSql,
  addForeignKeySql,
  addUniqueSql,
  changeColumnSql,
  dropColumnSql,
  dropConstraintSql,
  dropTableSql,
  primaryKeySql,
  realtimeSql,
  renameTableSql,
  rewritesValues,
  rowLevelSecuritySql,
  type ColumnDraft,
} from '../database/tableSql';
import { ColumnFields, emptyColumn, Flag } from './ColumnFields';
import { ForeignKeyForm, NameField } from './ForeignKeyForm';
import { SidePanel } from './SidePanel';
import { SqlReview, type Review } from './SqlReview';

interface TableStructureProps {
  readonly client: ApiClient;
  readonly schema: string;
  readonly table: Table;
  /**
   * Hears that the structure changed, and the name the table has now, null once dropped; resolves
   * to what then went wrong, or null.
   */
  readonly onChanged: (name: string | null) => Promise<string | null>;
  readonly onClose: () => void;
}

/** A change to review, and the name of the table after it. */
interface PendingChange extends Review {
  readonly nameAfter: string | null;
}

/** The form open; the structure itself when null. */
type Form =
  | { readonly kind: 'rename' | 'add-column' | 'primary-key' | 'unique' | 'check' | 'foreign-key' }
  | { readonly kind: 'change-column'; readonly column: Column };

const constraintLabels = {
  primary_key: 'primary key',
  foreign_key: 'foreign key',
  unique: 'unique',
  check: 'check',
  exclusion: 'exclusion',
} as const satisfies Record<Table['constraints'][number]['type'], string>;

/** The structure of a table as the catalog gives it, and the changes to it, one at a time. */
export function TableStructure({ client, schema, table, onChanged, onClose }: TableStructureProps) {
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState<PendingChange | null>(null);

  function review(title: string, sql: string, more: Partial<PendingChange> = {}) {
    setPending({ title, sql, nameAfter: table.name, ...more });
  }

  if (pending !== null) {
    return (
      <SidePanel title={`Structure of ${table.name}`} wide onClose={onClose}>
        <SqlReview
          client={client}
          tableName={table.name}
          review={pending}
          onDone={async () => {
            const problem = await onChanged(pending.nameAfter);
            if (problem === null) {
              setPending(null);
              setForm(null);
            }
            return problem;
          }}
          onBack={() => {
            setPending(null);
          }}
        />
      </SidePanel>
    );
  }
  return (
    <SidePanel title={`Structure of ${table.name}`} wide onClose={onClose}>
      {form === null ? (
        <Overview schema={schema} table={table} onReview={review} onForm={setForm} />
      ) : (
        <>
          <ChangeForm client={client} schema={schema} table={table} form={form} onReview={review} />
          <button
            type="button"
            onClick={() => {
              setForm(null);
            }}
          >
            Back to the structure
          </button>
        </>
      )}
    </SidePanel>
  );
}

type OnReview = (title: string, sql: string, more?: Partial<PendingChange>) => void;

interface OverviewProps {
  readonly schema: string;
  readonly table: Table;
  readonly onReview: OnReview;
  readonly onForm: (form: Form) => void;
}

function Overview({ schema, table, onReview, onForm }: OverviewProps) {
  const unique = new Set(
    table.unique_constraints
      .filter(({ columns }) => columns.length === 1)
      .flatMap(({ columns }) => columns),
  );
  const buttons = [
    ['Add column', 'add-column'],
    ['Primary key', 'primary-key'],
    ['Add unique', 'unique'],
    ['Add check', 'check'],
    ['Add foreign key', 'foreign-key'],
    ['Rename table', 'rename'],
  ] as const;
  return (
    <>
      <div className="actions">
        {buttons.map(([label, kind]) => (
          <button
            key={kind}
            type="button"
            onClick={() => {
              onForm({ kind });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid">
        <table aria-label="Columns">
          <thead>
            <tr>
              {['Column', 'Type', 'Default', 'NULL', 'Key', 'Actions'].map((title) => (
                <th key={title} scope="col">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.columns.map((column) => (
              <tr key={column.name}>
                <td>{column.name}</td>
                <td>{column.type}</td>
                <td>
                  {column.identity ? 'identity' : column.generated ? 'generated' : column.default}
                </td>
                <td>{column.nullable ? 'yes' : 'no'}</td>
                <td>
                  {[
                    table.primary_key.includes(column.name) && 'primary',
                    unique.has(column.name) && 'unique',
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </td>
                <td className="actions">
                  <button
                    type="button"
                    aria-label={`Change ${column.name}`}
                    onClick={() => {
                      onForm({ kind: 'change-column', column });
                    }}
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`Drop ${column.name}`}
                    onClick={() => {
                      onReview(
                        `Drop the column ${column.name}`,
                        dropColumnSql(schema, table.name, column.name),
                        { destroys: `The values of ${column.name} are deleted.` },
                      );
                    }}
                  >
                    Drop
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h4>Keys and conditions</h4>
      {table.constraints.length === 0 && <p>None.</p>}
      <ul className="constraints">
        {table.constraints.map((constraint) => (
          <li key={constraint.name}>
            <div>
              <strong>{constraint.name}</strong> <small>{constraintLabels[constraint.type]}</small>
              <br />
              <code>{constraint.definition}</code>
            </div>
            <button
              type="button"
              aria-label={`Drop ${constraint.name}`}
              onClick={() => {
                onReview(
                  `Drop ${constraint.name}`,
                  dropConstraintSql(schema, table.name, constraint.name),
                );
              }}
            >
              Drop
            </button>
          </li>
        ))}
      </ul>
      <h4>Access</h4>
      <Setting
        name="Row level security"
        enabled={table.row_level_security}
        onToggle={(enabled) => {
          onReview(
            `Turn row level security ${enabled ? 'on' : 'off'}`,
            rowLevelSecuritySql(schema, table.name, enabled),
          );
        }}
      />
      <Setting
        name="Realtime"
        enabled={table.realtime}
        onToggle={(enabled) => {
          onReview(
            `Turn Realtime ${enabled ? 'on' : 'off'}`,
            realtimeSql(schema, table.name, enabled),
          );
        }}
      />
      <div className="actions">
        <button
          type="button"
          className="danger"
          onClick={() => {
            onReview(`Drop ${table.name}`, dropTableSql(schema, table.name), {
              nameAfter: null,
              destroys: `The table ${table.name} and all its rows are deleted.`,
            });
          }}
        >
          Drop table
        </button>
      </div>
    </>
  );
}

interface SettingProps {
  readonly name: string;
  readonly enabled: boolean;
  readonly onToggle: (enabled: boolean) => void;
}

function Setting({ name, enabled, onToggle }: SettingProps) {
  return (
    <div className="actions">
      <span>{name}</span>
      <span className={enabled ? 'badge on' : 'badge off'}>{enabled ? 'on' : 'off'}</span>
      <button
        type="button"
        onClick={() => {
          onToggle(!enabled);
        }}
      >
        Turn {name === 'Realtime' ? name : 'RLS'} {enabled ? 'off' : 'on'}
      </button>
    </div>
  );
}

interface ChangeFormProps {
  readonly client: ApiClient;
  readonly schema: string;
  readonly table: Table;
  readonly form: Form;
  readonly onReview: OnReview;
}

function ChangeForm({ client, schema, table, form, onReview }: ChangeFormProps) {
  switch (form.kind) {
    case 'rename':
      return <RenameForm schema={schema} table={table} onReview={onReview} />;
    case 'add-column':
      return <AddColumnForm schema={schema} table={table} onReview={onReview} />;
    case 'change-column':
      return (
        <ChangeColumnForm schema={schema} table={table} column={form.column} onReview={onReview} />
      );
    case 'primary-key':
    case 'unique':
      return <KeyForm schema={schema} table={table} kind={form.kind} onReview={onReview} />;
    case 'check':
      return <CheckForm schema={schema} table={table} onReview={onReview} />;
    case 'foreign-key':
      return (
        <ForeignKeyForm
          client={client}
          schema={schema}
          table={table}
          onReview={(name, draft) => {
            onReview(
              `Reference ${draft.referencedTable}`,
              addForeignKeySql(schema, table.name, name, draft),
            );
          }}
        />
      );
  }
}

interface FormProps {
  readonly schema: string;
  readonly table: Table;
  readonly onReview: OnReview;
}

interface ReviewFormProps {
  readonly label: string;
  /** Opens the review; returns what is missing, or null. */
  readonly onSubmit: () => string | null;
  readonly children: ReactNode;
}

function ReviewForm({ label, onSubmit, children }: ReviewFormProps) {
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="structure-form"
      aria-label={label}
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(onSubmit());
      }}
    >
      <h4>{label}</h4>
      {children}
      {error !== null && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="submit">Review</button>
      </div>
    </form>
  );
}

function RenameForm({ schema, table, onReview }: FormProps) {
  const [name, setName] = useState(table.name);
  return (
    <ReviewForm
      label="Rename table"
      onSubmit={() => {
        if (name === '' || name === table.name) {
          return 'Give the table another name.';
        }
        onReview(`Rename ${table.name} to ${name}`, renameTableSql(schema, table.name, name), {
          nameAfter: name,
        });
        return null;
      }}
    >
      <label>
        Table name
        <input
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </label>
      <p className="warning">Requests that use the old name fail once the table is renamed.</p>
    </ReviewForm>
  );
}

function AddColumnForm({ schema, table, onReview }: FormProps) {
  const [column, setColumn] = useState(emptyColumn);
  return (
    <ReviewForm
      label="Add column"
      onSubmit={() => {
        if (column.name === '' || column.type.trim() === '') {
          return 'Give the column a name and a type.';
        }
        onReview(`Add the column ${column.name}`, addColumnSql(schema, table.name, column));
        return null;
      }}
    >
      <ColumnFields draft={column} identity={false} onChange={setColumn} />
      <Flag
        label="Unique"
        checked={column.unique}
        onChange={(unique) => {
          setColumn({ ...column, unique });
        }}
      />
    </ReviewForm>
  );
}

function ChangeColumnForm({
  schema,
  table,
  column,
  onReview,
}: FormProps & { readonly column: Column }) {
  const [draft, setDraft] = useState<ColumnDraft>({
    name: column.name,
    type: column.type,
    default: column.default ?? '',
    nullable: column.nullable,
  });
  const [using, setUsing] = useState('');
  const rewrites = rewritesValues(column.type, draft.type);
  return (
    <ReviewForm
      label={`Change ${column.name}`}
      onSubmit={() => {
        if (draft.name === '' || draft.type.trim() === '') {
          return 'Give the column a name and a type.';
        }
        const sql = changeColumnSql(schema, table.name, column, draft, using);
        if (sql === '') {
          return 'Nothing changes.';
        }
        onReview(
          `Change the column ${column.name}`,
          sql,
          rewrites
            ? {
                destroys: `The values of ${column.name} are converted from ${column.type} to ${draft.type.trim()}, and what the new type cannot hold is lost.`,
              }
            : {},
        );
        return null;
      }}
    >
      {column.generated ? (
        <label>
          Name
          <input
            value={draft.name}
            onChange={(event) => {
              setDraft({ ...draft, name: event.target.value });
            }}
          />
        </label>
      ) : (
        <ColumnFields draft={draft} identity={column.identity} onChange={setDraft} />
      )}
      {rewrites && (
        <label>
          Conversion of the values (USING, optional)
          <input
            value={using}
            placeholder={`${column.name}::${draft.type.trim()}`}
            onChange={(event) => {
              setUsing(event.target.value);
            }}
          />
        </label>
      )}
    </ReviewForm>
  );
}

function KeyForm({
  schema,
  table,
  kind,
  onReview,
}: FormProps & { readonly kind: 'primary-key' | 'unique' }) {
  const isPrimary = kind === 'primary-key';
  const [name, setName] = useState('');
  const [columns, setColumns] = useState<readonly string[]>(isPrimary ? table.primary_key : []);
  const current = table.constraints.find(({ type }) => type === 'primary_key')?.name ?? null;
  return (
    <ReviewForm
      label={isPrimary ? 'Primary key' : 'Add unique'}
      onSubmit={() => {
        if (columns.length === 0) {
          return 'Choose at least one column.';
        }
        if (!isPrimary) {
          onReview('Add a unique constraint', addUniqueSql(schema, table.name, name, columns));
          return null;
        }
        if (columns.join('\n') === table.primary_key.join('\n')) {
          return 'Nothing changes.';
        }
        onReview('Set the primary key', primaryKeySql(schema, table.name, current, columns));
        return null;
      }}
    >
      {!isPrimary && <NameField name={name} onChange={setName} />}
      <p>
        {columns.length === 0
          ? 'No column is chosen.'
          : `In this order: ${columns.join(', ')}. The order is the one in which you choose them.`}
      </p>
      {table.columns.map((column) => (
        <Flag
          key={column.name}
          label={column.name}
          checked={columns.includes(column.name)}
          onChange={(checked) => {
            setColumns(
              checked
                ? [...columns, column.name]
                : columns.filter((chosen) => chosen !== column.name),
            );
          }}
        />
      ))}
    </ReviewForm>
  );
}

function CheckForm({ schema, table, onReview }: FormProps) {
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  return (
    <ReviewForm
      label="Add check"
      onSubmit={() => {
        if (expression.trim() === '') {
          return 'Write the condition that every row must satisfy.';
        }
        onReview('Add a check', addCheckSql(schema, table.name, name, expression));
        return null;
      }}
    >
      <NameField name={name} onChange={setName} />
      <label>
        Condition (SQL)
        <textarea
          rows={2}
          value={expression}
          placeholder="price > 0"
          onChange={(event) => {
            setExpression(event.target.value);
          }}
        />
      </label>
    </ReviewForm>
  );
}
