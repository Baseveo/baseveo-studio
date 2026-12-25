import { useId } from 'react';

import { commonTypes, type ColumnDraft, type NewColumnDraft } from '../database/tableSql';

/** A text column to start from. */
export const emptyColumn: NewColumnDraft = {
  name: '',
  type: 'text',
  default: '',
  nullable: true,
  identity: false,
  primaryKey: false,
  unique: false,
};

interface ColumnFieldsProps<Draft extends ColumnDraft> {
  readonly draft: Draft;
  /** Postgres numbers the column: it has no default and never holds NULL. */
  readonly identity: boolean;
  readonly onChange: (draft: Draft) => void;
}

/** The name, type, default and NULL of a column. */
export function ColumnFields<Draft extends ColumnDraft>({
  draft,
  identity,
  onChange,
}: ColumnFieldsProps<Draft>) {
  const types = useId();
  return (
    <>
      <label>
        Name
        <input
          value={draft.name}
          onChange={(event) => {
            onChange({ ...draft, name: event.target.value });
          }}
        />
      </label>
      <label>
        Type
        <input
          list={types}
          value={draft.type}
          onChange={(event) => {
            onChange({ ...draft, type: event.target.value });
          }}
        />
        <datalist id={types}>
          {commonTypes.map((type) => (
            <option key={type} value={type} />
          ))}
        </datalist>
      </label>
      <label>
        Default (SQL)
        <input
          value={identity ? '' : draft.default}
          placeholder={identity ? 'numbered by Postgres' : 'none'}
          disabled={identity}
          onChange={(event) => {
            onChange({ ...draft, default: event.target.value });
          }}
        />
      </label>
      {!identity && (
        <label className="checkbox">
          <input
            type="checkbox"
            checked={draft.nullable}
            onChange={(event) => {
              onChange({ ...draft, nullable: event.target.checked });
            }}
          />
          Accepts NULL
        </label>
      )}
    </>
  );
}

interface FlagProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

/** A choice to make or not. */
export function Flag({ label, checked, onChange }: FlagProps) {
  return (
    <label className="checkbox">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {label}
    </label>
  );
}
