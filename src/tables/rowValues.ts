/**
 * Conversions between rows read through the rest service, the text fields that edit them and the
 * text values that Postgres reads.
 * @module
 */
import type { Column, Row, Table } from '../api/schemas';
import { arrayLiteral, type SqlValue, type SqlValues } from '../database/sql';
import { typeFamily } from './columnTypes';

/** What the user typed for one column. */
export interface FieldState {
  readonly text: string;
  readonly isNull: boolean;
}

/** The row form, one field per column name. */
export type FormFields = Readonly<Record<string, FieldState>>;

/** Values to save, or the first problem found in the form. */
export type Conversion = { ok: true; values: SqlValues } | { ok: false; error: string };

/** Whether rows of table can be changed: tables only, and only with a primary key to find them. */
export function canEditRows(table: Table): boolean {
  return table.kind === 'table' && table.primary_key.length > 0;
}

/** Columns shown in the row form: generated columns are computed and cannot be written. */
export function formColumns(table: Table): Column[] {
  return table.columns.filter((column) => !column.generated);
}

/** Text shown for a value in the grid and in the form. */
export function displayValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  return JSON.stringify(value);
}

/** Form fields filled from row, or empty for a new row. */
export function fieldsFromRow(columns: readonly Column[], row?: Row): FormFields {
  const fields: Record<string, FieldState> = {};
  for (const column of columns) {
    const value = row?.[column.name];
    fields[column.name] = {
      text: displayValue(value),
      isNull: row !== undefined && value === null,
    };
  }
  return fields;
}

/**
 * Values for a new row. An empty field is left out so Postgres applies the column default;
 * other text is sent as is and converted by Postgres to the column type.
 */
export function buildInsert(columns: readonly Column[], fields: FormFields): Conversion {
  const values: Record<string, SqlValue> = {};
  for (const column of columns) {
    const field = fields[column.name];
    if (field === undefined || (!field.isNull && field.text === '')) {
      continue;
    }
    const converted = convert(column, field);
    if (!converted.ok) {
      return converted;
    }
    values[column.name] = converted.value;
  }
  return { ok: true, values };
}

/** Values of the fields that differ from original, so an edit only writes what changed. */
export function buildUpdate(
  columns: readonly Column[],
  original: Row,
  fields: FormFields,
): Conversion {
  const before = fieldsFromRow(columns, original);
  const values: Record<string, SqlValue> = {};
  for (const column of columns) {
    const field = fields[column.name];
    const previous = before[column.name];
    if (
      field === undefined ||
      (field.isNull === previous?.isNull && field.text === previous.text)
    ) {
      continue;
    }
    const converted = convert(column, field);
    if (!converted.ok) {
      return converted;
    }
    values[column.name] = converted.value;
  }
  return { ok: true, values };
}

/** The text Postgres reads for a value of column that came from the rest service. */
export function postgresText(column: Column, value: unknown): SqlValue {
  if (value === null || value === undefined) {
    return null;
  }
  return Array.isArray(value) && typeFamily(column.type) === 'array'
    ? arrayLiteral(value, /^jsonb?\[/.test(column.type))
    : displayValue(value);
}

/** Primary key values of row, used to target it in an update or a delete. */
export function rowKey(table: Table, row: Row): SqlValues {
  return Object.fromEntries(
    table.columns
      .filter((column) => table.primary_key.includes(column.name))
      .map((column) => [column.name, postgresText(column, row[column.name])]),
  );
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function convert(
  column: Column,
  field: FieldState,
): { ok: true; value: SqlValue } | { ok: false; error: string } {
  if (field.isNull) {
    return { ok: true, value: null };
  }
  if (typeFamily(column.type) === 'json' && !parseJson(field.text).ok) {
    return { ok: false, error: `Invalid JSON in column ${column.name}.` };
  }
  return { ok: true, value: typedText(column, field.text) };
}

/**
 * The text Postgres reads for a value that was typed, or read from a file. An array is shown as
 * JSON, and accepted as a Postgres literal too: {a,b}. Any other text stays as it is: a parsed
 * document would lose the digits of its large numbers.
 */
export function typedText(column: Column, text: string): SqlValue {
  if (typeFamily(column.type) === 'array' && text.trimStart().startsWith('[')) {
    const parsed = parseJson(text);
    if (parsed.ok && Array.isArray(parsed.value)) {
      return postgresText(column, parsed.value);
    }
  }
  return text;
}
