import { useState, type SubmitEvent } from 'react';

import type { Column } from '../api/schemas';
import { FieldInput } from './FieldInput';
import type { FieldState, FormFields } from './rowValues';

interface RowFormProps {
  readonly columns: readonly Column[];
  /** What the form opens with. */
  readonly initial: FormFields;
  /** Whether the row exists, and is edited, or is a new one. */
  readonly existing: boolean;
  /** Keeps the fields for the next save; returns why it cannot, or null. */
  readonly onKeep: (fields: FormFields) => string | null;
  readonly onCancel: () => void;
}

/** Form of a whole row, one field per writable column. */
export function RowForm({ columns, initial, existing, onKeep, onCancel }: RowFormProps) {
  const [fields, setFields] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function change(name: string, field: FieldState) {
    setFields((current) => ({ ...current, [name]: field }));
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(onKeep(fields));
  }

  return (
    <form className="row-form" aria-label={existing ? 'Edit row' : 'New row'} onSubmit={submit}>
      {columns.map((column) => {
        const field = fields[column.name] ?? { text: '', isNull: false };
        // Identity values come from a sequence.
        const locked = existing && column.identity;
        const hint = column.identity ? 'automatic' : (column.default ?? undefined);
        return (
          <div className="field" key={column.name}>
            <label>
              <span>
                {column.name} <small>{column.type}</small>
              </span>
              <FieldInput
                column={column}
                field={field}
                placeholder={existing ? undefined : hint}
                disabled={locked || field.isNull}
                onChange={(text) => {
                  change(column.name, { ...field, text });
                }}
              />
            </label>
            {column.nullable && !locked && (
              <label className="null-toggle">
                <input
                  type="checkbox"
                  checked={field.isNull}
                  onChange={(event) => {
                    change(column.name, { ...field, isNull: event.target.checked });
                  }}
                />
                NULL ({column.name})
              </label>
            )}
          </div>
        );
      })}
      {error !== null && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="submit">{existing ? 'Keep changes' : 'Add row'}</button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
