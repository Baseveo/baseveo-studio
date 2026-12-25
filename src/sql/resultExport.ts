/**
 * Writes a result as CSV, JSON or Markdown, from the rows already received.
 * @module
 */
import type { QueryResult } from '../api/schemas';
import { csvField } from '../tables/rowExport';

/** The formats a result can be copied in. */
export const resultFormats = [
  { format: 'csv', label: 'CSV', type: 'text/csv' },
  { format: 'json', label: 'JSON', type: 'application/json' },
  { format: 'markdown', label: 'Markdown', type: 'text/markdown' },
] as const;

/** A format a result can be copied in. */
export type ResultFormat = (typeof resultFormats)[number]['format'];

type Result = Pick<QueryResult, 'columns' | 'rows'>;

/** The column names, with a number after those that come again: an object holds a name once. */
function distinctNames(result: Result): string[] {
  const taken = new Set<string>();
  return result.columns.map(({ name }) => {
    let distinct = name;
    for (let number = 2; taken.has(distinct); number += 1) {
      distinct = `${name}_${String(number)}`;
    }
    taken.add(distinct);
    return distinct;
  });
}

function markdownCell(value: string | null): string {
  return (value ?? 'NULL').replace(/[\\|<]/g, '\\$&').replace(/\r\n|\r|\n/g, '<br>');
}

/** The whole result in format; the values are text, as Postgres prints them, or null. */
export function writeResult(result: Result, format: ResultFormat): string {
  const names = result.columns.map((column) => column.name);
  switch (format) {
    case 'csv':
      return [names, ...result.rows]
        .map((values) => `${values.map(csvField).join(',')}\r\n`)
        .join('');
    case 'json': {
      const keys = distinctNames(result);
      const objects = result.rows.map((row) =>
        Object.fromEntries(keys.map((key, index) => [key, row[index] ?? null])),
      );
      return `${JSON.stringify(objects, null, 2)}\n`;
    }
    case 'markdown':
      return [names, names.map(() => '---'), ...result.rows]
        .map((values, line) => {
          const cells = line === 1 ? values : values.map(markdownCell);
          return `| ${cells.join(' | ')} |\n`;
        })
        .join('');
  }
}
