/**
 * Imports the records of a CSV file into a table, in batches that are each saved whole or not at
 * all.
 * @module
 */
import { ApiError, errorMessage, outcomeUnknown, type ApiClient } from '../api/client';
import type { Column } from '../api/schemas';
import { insertStatement, type SqlValue, type Statement } from '../database/sql';
import type { CsvRecord } from './csv';
import { typedText } from './rowValues';

/** Largest file read, in bytes. */
export const maxImportBytes = 50 * 1024 * 1024;

/** Most rows imported from one file. */
export const maxImportRows = 100_000;

/** Rows of a transaction. */
export const batchRows = 500;

/** The meta service refuses a body over 1 MiB; this leaves room for what surrounds the rows. */
const maxBatchBytes = 1024 * 1024 - 1024;

/** The text of file, or why it cannot be read. */
export async function readTextFile(
  file: File,
): Promise<
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string }
> {
  // Before the file is in memory.
  if (file.size > maxImportBytes) {
    return { ok: false, error: 'This file is over 50 MB: use psql and its \\copy command.' };
  }
  try {
    // Refuses what is not UTF-8 instead of replacing it, and drops the byte order mark.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    return { ok: true, text };
  } catch (caught) {
    return {
      ok: false,
      error:
        caught instanceof TypeError
          ? 'This file is not in UTF-8: export it again as CSV UTF-8.'
          : 'This file cannot be read.',
    };
  }
}

/** Where the fields of a record go: a column of the table for each, or null to ignore it. */
export type Mapping = readonly (Column | null)[];

/** Matches the names of a header to columns, whatever their case, each column once. */
export function mapByName(names: readonly SqlValue[], columns: readonly Column[]): Mapping {
  const free = new Set(columns);
  return names.map((name) => {
    const wanted = (name ?? '').trim();
    const candidates = [...free];
    const match =
      candidates.find((column) => column.name === wanted) ??
      candidates.find((column) => column.name.toLowerCase() === wanted.toLowerCase());
    if (match === undefined) {
      return null;
    }
    free.delete(match);
    return match;
  });
}

/** How the rows of a file become rows of the table. */
export interface ImportPlan {
  readonly schema: string;
  readonly table: string;
  readonly mapping: Mapping;
  /** What a field with nothing in it is; two double quotes always are an empty text. */
  readonly emptyAs: 'null' | 'text';
}

/** The INSERT of record. */
export function importStatement(plan: ImportPlan, record: CsvRecord): Statement {
  const values: Record<string, SqlValue> = {};
  let keepIdentity = false;
  plan.mapping.forEach((column, index) => {
    if (column !== null) {
      const field = record.fields[index] ?? (plan.emptyAs === 'null' ? null : '');
      values[column.name] = field === null ? null : typedText(column, field);
      keepIdentity ||= column.identity;
    }
  });
  return insertStatement(plan.schema, plan.table, values, { keepIdentity });
}

/** A run of records, from start to before end. */
interface Batch {
  readonly start: number;
  readonly end: number;
}

/**
 * Cuts records into batches, by number and by the size of the request, or says what forbids the
 * import: nothing is written then.
 */
export function planBatches(
  plan: ImportPlan,
  records: readonly CsvRecord[],
):
  | { readonly ok: true; readonly batches: readonly Batch[] }
  | { readonly ok: false; readonly error: string } {
  if (records.length > maxImportRows) {
    return {
      ok: false,
      error: `This file has ${records.length.toLocaleString('en')} rows, and Studio imports at most ${maxImportRows.toLocaleString('en')}: split it, or use psql and its \\copy command.`,
    };
  }
  const width = plan.mapping.length;
  const batches: Batch[] = [];
  const encoder = new TextEncoder();
  let start = 0;
  let bytes = 0;
  for (const [index, record] of records.entries()) {
    if (record.fields.length !== width) {
      return {
        ok: false,
        error: `Line ${String(record.line)} has ${String(record.fields.length)} fields, and the first line ${String(width)}.`,
      };
    }
    const size = encoder.encode(JSON.stringify(importStatement(plan, record))).length + 1;
    if (size > maxBatchBytes) {
      return {
        ok: false,
        error: `Line ${String(record.line)} is too large to import here (over 1 MB): use psql and its \\copy command.`,
      };
    }
    if (index - start === batchRows || bytes + size > maxBatchBytes) {
      batches.push({ start, end: index });
      start = index;
      bytes = 0;
    }
    bytes += size;
  }
  if (start < records.length) {
    batches.push({ start, end: records.length });
  }
  return { ok: true, batches };
}

/** How an import ended. */
export interface ImportEnd {
  /** Rows that are in the table. */
  readonly imported: number;
  /** The line of the last of them; null without any. */
  readonly lastLine: number | null;
  readonly failure: {
    readonly message: string;
    /** The record that was refused, when Postgres named one. */
    readonly record: CsvRecord | null;
  } | null;
}

/**
 * Imports records batch after batch. The first that is refused stops the import, as does
 * cancelled after the batch under way; the batches before it stay in the table.
 */
export async function runImport(
  client: ApiClient,
  plan: ImportPlan,
  records: readonly CsvRecord[],
  batches: readonly Batch[],
  cancelled: () => boolean,
  onProgress: (imported: number) => void,
): Promise<ImportEnd> {
  let imported = 0;
  const end = (failure: ImportEnd['failure']): ImportEnd => ({
    imported,
    lastLine: records[imported - 1]?.line ?? null,
    failure,
  });
  for (const batch of batches) {
    if (cancelled()) {
      break;
    }
    const rows = records.slice(batch.start, batch.end);
    try {
      await client.runStatements(rows.map((record) => importStatement(plan, record)));
    } catch (caught) {
      const record =
        caught instanceof ApiError && caught.statement !== undefined
          ? (rows[caught.statement] ?? null)
          : null;
      const lines = `lines ${String(rows[0]?.line)} to ${String(rows.at(-1)?.line)}`;
      const message = errorMessage(caught);
      return end({
        record,
        message:
          record !== null
            ? `Line ${String(record.line)}: ${message}`
            : outcomeUnknown(caught)
              ? `${message} It is not known whether ${lines} were imported: check before you import them again.`
              : `L${lines.slice(1)}: ${message}`,
      });
    }
    imported = batch.end;
    onProgress(imported);
  }
  return end(null);
}
