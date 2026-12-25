import { useRef, useState } from 'react';

import type { Column } from '../api/schemas';
import { FieldInput } from './FieldInput';
import type { FieldState } from './rowValues';

interface CellEditorProps {
  readonly column: Column;
  readonly initial: FieldState;
  /** Keeps the value for the next save; returns why it cannot, or null. */
  readonly onKeep: (field: FieldState) => string | null;
  readonly onCancel: () => void;
}

/**
 * Editor in the place of a cell: Enter, or leaving it, keeps the value and Escape gives up. Shift
 * and Enter start a new line.
 */
export function CellEditor({ column, initial, onKeep, onCancel }: CellEditorProps) {
  const [field, setField] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  // The browser reports that the focus is lost when a closed editor goes away.
  const closed = useRef(false);

  function keep() {
    if (closed.current) {
      return;
    }
    closed.current = true;
    const refusal = onKeep(field);
    if (refusal !== null) {
      closed.current = false;
      setError(refusal);
    }
  }

  return (
    <div
      className="cell-editor"
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault();
          keep();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closed.current = true;
          onCancel();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          keep();
        }
      }}
    >
      <FieldInput
        column={column}
        field={field}
        label={`Value of ${column.name}`}
        placeholder={field.isNull ? 'NULL' : undefined}
        autoFocus
        onChange={(text) => {
          setField({ text, isNull: false });
        }}
      />
      {column.nullable && (
        <label className="null-toggle">
          <input
            type="checkbox"
            checked={field.isNull}
            onChange={(event) => {
              setField({ text: '', isNull: event.target.checked });
            }}
          />
          NULL
        </label>
      )}
      {error !== null && <p role="alert">{error}</p>}
    </div>
  );
}
