import { useState, type SubmitEvent } from 'react';

import type { Column, Row } from '../api/schemas';
import { fieldsFromRow, type FieldState, type FormFields } from './rowValues';

interface RowFormProps {
  readonly columns: readonly Column[];
  /** The row being edited; undefined for a new row. */
  readonly row?: Row;
  /** Saves the fields; resolves to an error message, or null once saved. */
  readonly onSave: (fields: FormFields) => Promise<string | null>;
  readonly onCancel: () => void;
}

/** Form to insert a row or edit one, one field per writable column. */
export function RowForm({ columns, row, onSave, onCancel }: RowFormProps) {
  const [fields, setFields] = useState<FormFields>(() => fieldsFromRow(columns, row));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const editing = row !== undefined;

  function change(name: string, update: Partial<FieldState>) {
    setFields((current) => ({
      ...current,
      [name]: { text: '', isNull: false, ...current[name], ...update },
    }));
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(await onSave(fields));
    setSaving(false);
  }

  return (
    <form
      className="row-form"
      aria-label={editing ? 'Modifier la ligne' : 'Nouvelle ligne'}
      onSubmit={(event) => void submit(event)}
    >
      {columns.map((column) => {
        const field = fields[column.name] ?? { text: '', isNull: false };
        // Keys identify the row being edited; identity values come from a sequence.
        const locked = editing && column.identity;
        const hint = column.identity ? 'automatique' : (column.default ?? undefined);
        return (
          <div className="field" key={column.name}>
            <label>
              {column.name} <small>{column.type}</small>
              <input
                value={field.text}
                placeholder={editing ? undefined : hint}
                disabled={locked || field.isNull}
                onChange={(event) => {
                  change(column.name, { text: event.target.value });
                }}
              />
            </label>
            {column.nullable && !locked && (
              <label className="null-toggle">
                <input
                  type="checkbox"
                  checked={field.isNull}
                  onChange={(event) => {
                    change(column.name, { isNull: event.target.checked });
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
        <button type="submit" disabled={saving}>
          {editing ? 'Enregistrer' : 'Ajouter'}
        </button>
        <button type="button" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}
