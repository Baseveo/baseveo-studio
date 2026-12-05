/**
 * Conversions between rows read through the rest service and the text fields of the row form.
 * @module
 */
import type { Column, Row, Table } from '../api/schemas';
import type { RowKey } from '../api/client';

/** What the user typed for one column. */
export interface FieldState {
  readonly text: string;
  readonly isNull: boolean;
}

/** The row form, one field per column name. */
export type FormFields = Readonly<Record<string, FieldState>>;

/** Values to send, or the first problem found in the form. */
export type Conversion = { ok: true; values: Row } | { ok: false; error: string };

const jsonTypes = new Set(['json', 'jsonb']);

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
  const values: Row = {};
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
  const values: Row = {};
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

/** Primary key values of row, used to target it in an update or a delete. */
export function rowKey(table: Table, row: Row): RowKey {
  return Object.fromEntries(table.primary_key.map((column) => [column, row[column]]));
}

function convert(
  column: Column,
  field: FieldState,
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (field.isNull) {
    return { ok: true, value: null };
  }
  if (!jsonTypes.has(column.type)) {
    return { ok: true, value: field.text };
  }
  try {
    return { ok: true, value: JSON.parse(field.text) as unknown };
  } catch {
    return { ok: false, error: `JSON invalide dans la colonne ${column.name}.` };
  }
}
