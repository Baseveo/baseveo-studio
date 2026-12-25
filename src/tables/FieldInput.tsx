import type { Column } from '../api/schemas';
import { typeFamily } from './columnTypes';
import type { FieldState } from './rowValues';

interface FieldInputProps {
  readonly column: Column;
  readonly field: FieldState;
  readonly disabled?: boolean;
  readonly placeholder?: string | undefined;
  /** Names the control when no label does. */
  readonly label?: string;
  readonly autoFocus?: boolean;
  readonly onChange: (text: string) => void;
}

/** The control that edits a value of column as text, which Postgres converts. */
export function FieldInput({
  column,
  field,
  disabled = false,
  placeholder,
  label,
  autoFocus = false,
  onChange,
}: FieldInputProps) {
  const shared = { 'aria-label': label, autoFocus, disabled };
  const family = typeFamily(column.type);
  if (family === 'boolean') {
    return (
      <select
        {...shared}
        value={field.text}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value="">{field.isNull ? 'NULL' : (placeholder ?? '')}</option>
        <option>true</option>
        <option>false</option>
      </select>
    );
  }
  // An input would drop the line breaks of a text. Numbers stay text, with every digit.
  if (family === 'text' || family === 'json') {
    return (
      <textarea
        {...shared}
        rows={family === 'json' ? 4 : Math.min(8, field.text.split('\n').length)}
        value={field.text}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    );
  }
  return (
    <input
      {...shared}
      inputMode={family === 'number' ? 'decimal' : undefined}
      value={field.text}
      placeholder={placeholder}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}
