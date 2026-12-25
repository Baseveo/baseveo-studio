/**
 * Writes rows as a CSV file or as SQL. A missing value and an empty text stay apart in both: in
 * CSV, the first is an empty field and the second two double quotes.
 * @module
 */
import type { ApiClient } from '../api/client';
import type { Row, Table } from '../api/schemas';
import { qualifiedName, quoteIdentifier, quoteLiteral, type SqlValue } from '../database/sql';
import { completeOrder, selectList, type RowQuery } from './rowQuery';
import { displayValue, formColumns, postgresText } from './rowValues';

/** The files an export can make. */
export type ExportFormat = 'csv' | 'sql';

/** An export of more rows does not start: the file is made in the browser's memory. */
export const maxExportRows = 100_000;

/** Rows asked for at a time; the rest service may give fewer. */
const rowsPerRequest = 1000;

/** One field of a CSV file (RFC 4180). */
export function csvField(value: SqlValue): string {
  if (value === null) {
    return '';
  }
  return value === '' || /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function csvLine(values: readonly SqlValue[]): string {
  return `${values.map(csvField).join(',')}\r\n`;
}

/** What comes before the rows: the column names, in CSV. */
export function exportHeader(format: ExportFormat, table: Table): string {
  return format === 'csv' ? csvLine(table.columns.map((column) => column.name)) : '';
}

/** Rows in format: a line of CSV or an INSERT for each. */
export function exportRows(
  format: ExportFormat,
  schema: string,
  table: Table,
  rows: readonly Row[],
): string {
  if (format === 'csv') {
    return rows
      .map((row) =>
        csvLine(
          table.columns.map((column) => {
            const value = row[column.name];
            return value === null || value === undefined ? null : displayValue(value);
          }),
        ),
      )
      .join('');
  }
  // Generated columns are computed again. Identity values are kept, since other rows name them.
  const columns = formColumns(table);
  const overriding = columns.some((column) => column.identity) ? ' OVERRIDING SYSTEM VALUE' : '';
  const target = `INSERT INTO ${qualifiedName(schema, table.name)} (${columns
    .map((column) => quoteIdentifier(column.name))
    .join(', ')})${overriding} VALUES`;
  return rows
    .map((row) => {
      const values = columns.map((column) => quoteLiteral(postgresText(column, row[column.name])));
      return `${target} (${values.join(', ')});\n`;
    })
    .join('');
}

/** The end of a reading: the rows were all given, or there are too many of them. */
export type ReadingEnd =
  { readonly kind: 'done' } | { readonly kind: 'too-many'; readonly total: number };

/**
 * Reads the rows that the filters of query keep, in its order, page by page, and gives each page
 * to onRows with the number of rows expected. Stops with an ApiError when signal aborts.
 */
export async function readEveryRow(
  client: ApiClient,
  table: Table,
  query: Pick<RowQuery, 'filters' | 'order'>,
  signal: AbortSignal,
  onRows: (rows: readonly Row[], total: number | null) => void,
): Promise<ReadingEnd> {
  const page = {
    limit: rowsPerRequest,
    filters: query.filters,
    order: completeOrder(query.order, table),
    select: selectList(table.columns),
  };
  let read = await client.readRows(table.name, { ...page, offset: 0, count: 'exact' }, signal);
  const total = read.total;
  if (total !== null && total > maxExportRows) {
    return { kind: 'too-many', total };
  }
  let offset = 0;
  while (read.rows.length > 0) {
    onRows(read.rows, total);
    // By the rows received: the service gives fewer than asked when MAX_ROWS is lower.
    offset += read.rows.length;
    if (total !== null && offset >= total) {
      break;
    }
    if (offset >= maxExportRows) {
      return { kind: 'too-many', total: offset };
    }
    read = await client.readRows(table.name, { ...page, offset }, signal);
  }
  return { kind: 'done' };
}
