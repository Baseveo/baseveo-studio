/**
 * Reads CSV files (RFC 4180), with a line feed or CRLF at the end of lines.
 * @module
 */
import type { SqlValue } from '../database/sql';

/** The separators an import accepts. */
export const separators = [
  { separator: ',', label: 'Comma' },
  { separator: ';', label: 'Semicolon' },
  { separator: '\t', label: 'Tab' },
] as const;

/** What stands between two fields. */
export type Separator = (typeof separators)[number]['separator'];

/** A record of the file. */
export interface CsvRecord {
  /** The line of the file where it starts, from 1: a quoted field can hold line breaks. */
  readonly line: number;
  /** Null for a field with nothing in it, not even quotes; "" gives an empty text. */
  readonly fields: readonly SqlValue[];
}

/** The records of a file, or the first thing wrong with it. */
export type CsvReading =
  | { readonly ok: true; readonly records: readonly CsvRecord[] }
  | { readonly ok: false; readonly line: number; readonly error: string };

function countLineBreaks(text: string): number {
  return text.split('\n').length - 1;
}

/** Reads text; blank lines are kept, as records of one empty field. */
export function parseCsv(text: string, separator: Separator): CsvReading {
  const records: CsvRecord[] = [];
  const plainEnd = new RegExp(`[${separator}\r\n"]`, 'g');
  let index = 0;
  let line = 1;
  while (index < text.length) {
    const start = line;
    const fields: SqlValue[] = [];
    let ended = false;
    while (!ended) {
      if (text[index] === '"') {
        let value = '';
        let from = index + 1;
        for (;;) {
          const quote = text.indexOf('"', from);
          if (quote === -1) {
            return { ok: false, line, error: 'A quoted field is never closed.' };
          }
          value += text.slice(from, quote);
          index = quote + 1;
          if (text[index] !== '"') {
            break;
          }
          value += '"';
          from = index + 1;
        }
        fields.push(value);
        line += countLineBreaks(value);
      } else {
        plainEnd.lastIndex = index;
        const end = plainEnd.exec(text)?.index ?? text.length;
        if (text[end] === '"') {
          return {
            ok: false,
            line,
            error: 'A quote stands inside a field that does not start with one.',
          };
        }
        fields.push(end === index ? null : text.slice(index, end));
        index = end;
      }

      const next = text[index];
      if (next === separator) {
        index += 1;
      } else if (next === undefined) {
        ended = true;
      } else if (next === '\n' || (next === '\r' && text[index + 1] === '\n')) {
        index += next === '\n' ? 1 : 2;
        line += 1;
        ended = true;
      } else {
        return {
          ok: false,
          line,
          error:
            next === '\r'
              ? 'A line ends with a carriage return alone.'
              : 'Text follows the closing quote of a field.',
        };
      }
    }
    records.push({ line: start, fields });
  }
  return { ok: true, records };
}

/** The separator that the first line of text uses most. */
export function guessSeparator(text: string): Separator {
  const firstLine = text.slice(0, 10_000).split('\n', 1)[0] ?? '';
  let best: Separator = ',';
  for (const { separator } of separators) {
    if (firstLine.split(separator).length > firstLine.split(best).length) {
      best = separator;
    }
  }
  return best;
}
