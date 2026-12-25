import { useEffect, useMemo, useRef, useState } from 'react';

import type { ApiClient } from '../api/client';
import type { Table } from '../api/schemas';
import type { SqlValue } from '../database/sql';
import { guessSeparator, parseCsv, separators, type Separator } from './csv';
import {
  mapByName,
  planBatches,
  readTextFile,
  runImport,
  type ImportEnd,
  type ImportPlan,
} from './rowImport';
import { formColumns } from './rowValues';
import { SidePanel } from './SidePanel';

/** Rows of the file shown before it is imported. */
const previewRows = 20;

interface ImportPanelProps {
  readonly client: ApiClient;
  readonly schema: string;
  readonly table: Table;
  /** Hears whether an import is under way. */
  readonly onRunning: (running: boolean) => void;
  /** Hears that rows were added. */
  readonly onImported: () => void;
  readonly onClose: () => void;
}

/** Fills a table from a CSV file, read in the browser. */
export function ImportPanel({
  client,
  schema,
  table,
  onRunning,
  onImported,
  onClose,
}: ImportPanelProps) {
  const [text, setText] = useState<string | null>(null);
  const [separator, setSeparator] = useState<Separator>(',');
  const [hasHeader, setHasHeader] = useState(true);
  const [emptyAs, setEmptyAs] = useState<ImportPlan['emptyAs']>('null');
  // The columns chosen by hand, by place in the file; null ignores the field.
  const [choices, setChoices] = useState<Readonly<Record<number, string | null>>>({});
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  const [end, setEnd] = useState<(ImportEnd & { readonly cancelled: boolean }) | null>(null);
  const cancelled = useRef(false);
  const latestFile = useRef<File | null>(null);
  const running = imported !== null;

  // Leaving the table stops the import after the batch under way.
  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);

  const columns = useMemo(() => formColumns(table), [table]);
  const reading = useMemo(
    () => (text === null ? null : parseCsv(text, separator)),
    [text, separator],
  );
  const { names, records } = useMemo(() => {
    const all = reading?.ok === true ? reading.records : [];
    const width = all[0]?.fields.length ?? 0;
    // A blank line is a row only in a file of one column.
    const kept =
      width > 1 ? all.filter(({ fields }) => fields.length > 1 || fields[0] !== null) : all;
    return hasHeader
      ? { names: kept[0]?.fields ?? [], records: kept.slice(1) }
      : {
          names: (kept[0]?.fields ?? []).map((_field, index) => `Field ${String(index + 1)}`),
          records: kept,
        };
  }, [reading, hasHeader]);
  const mapping = useMemo(() => {
    const proposed = hasHeader
      ? mapByName(names, columns)
      : names.map((_name, index) => columns[index] ?? null);
    return proposed.map((column, index) => {
      const choice = choices[index];
      return choice === undefined
        ? column
        : (columns.find((candidate) => candidate.name === choice) ?? null);
    });
  }, [names, columns, hasHeader, choices]);

  const mapped = mapping.filter((column) => column !== null);
  const twice = mapped.find((column, index) => mapped.indexOf(column) !== index);
  const problem =
    reading?.ok === false
      ? `Line ${String(reading.line)}: ${reading.error}`
      : reading !== null && records.length === 0
        ? 'This file has no rows.'
        : twice !== undefined
          ? `Two fields go to the column ${twice.name}.`
          : reading !== null && mapped.length === 0
            ? 'No field goes to a column of the table.'
            : null;

  async function choose(file: File | undefined) {
    if (file === undefined) {
      return;
    }
    latestFile.current = file;
    setText(null);
    setEnd(null);
    setChoices({});
    setError(null);
    const read = await readTextFile(file);
    // Another file may have been chosen while this one was read.
    if (latestFile.current !== file) {
      return;
    }
    if (read.ok) {
      setText(read.text);
      setSeparator(guessSeparator(read.text));
    } else {
      setError(read.error);
    }
  }

  async function run() {
    const plan: ImportPlan = { schema, table: table.name, mapping, emptyAs };
    const planned = planBatches(plan, records);
    setEnd(null);
    if (!planned.ok) {
      setError(planned.error);
      return;
    }
    setError(null);
    setImported(0);
    onRunning(true);
    cancelled.current = false;
    const result = await runImport(
      client,
      plan,
      records,
      planned.batches,
      () => cancelled.current,
      setImported,
    );
    setEnd({ ...result, cancelled: result.failure === null && result.imported < records.length });
    setImported(null);
    onRunning(false);
    if (result.imported > 0) {
      onImported();
    }
  }

  return (
    <SidePanel
      title={`Import into ${table.name}`}
      onClose={() => {
        if (running) {
          cancelled.current = true;
        } else {
          onClose();
        }
      }}
    >
      <label>
        CSV file, chosen or dropped here
        <input
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          className="file-drop"
          disabled={running}
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </label>

      {reading !== null && (
        <fieldset disabled={running}>
          <legend>Reading</legend>
          <label>
            Separator
            <select
              value={separator}
              onChange={(event) => {
                const chosen = separators.find((known) => known.separator === event.target.value);
                if (chosen !== undefined) {
                  setSeparator(chosen.separator);
                  setChoices({});
                }
              }}
            >
              {separators.map((known) => (
                <option key={known.separator} value={known.separator}>
                  {known.label}
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={hasHeader}
              onChange={(event) => {
                setHasHeader(event.target.checked);
                setChoices({});
              }}
            />
            The first line is a header
          </label>
          <label>
            A field with nothing in it is
            <select
              value={emptyAs}
              onChange={(event) => {
                setEmptyAs(event.target.value === 'text' ? 'text' : 'null');
              }}
            >
              <option value="null">NULL</option>
              <option value="text">an empty text</option>
            </select>
          </label>
        </fieldset>
      )}

      {names.length > 0 && (
        <fieldset disabled={running}>
          <legend>Columns</legend>
          {names.map((name, index) => (
            <label key={index}>
              {name ?? `Field ${String(index + 1)}`}
              <select
                value={mapping[index]?.name ?? ''}
                onChange={(event) => {
                  // An empty option is the only one that names no column.
                  const chosen = event.target.selectedIndex === 0 ? null : event.target.value;
                  setChoices({ ...choices, [index]: chosen });
                }}
              >
                <option value="">Ignore</option>
                {columns.map((column) => (
                  <option key={column.name} value={column.name}>
                    {column.name} ({column.type})
                  </option>
                ))}
              </select>
            </label>
          ))}
          <small>The other columns of the table take their default.</small>
          {mapped.some((column) => column.identity) && (
            <small>The sequence of an identity column does not follow the imported values.</small>
          )}
        </fieldset>
      )}

      {(problem ?? error) !== null && <p role="alert">{problem ?? error}</p>}
      {reading !== null && (
        <div className="actions">
          {running ? (
            <>
              <button
                type="button"
                onClick={() => {
                  cancelled.current = true;
                }}
              >
                Cancel after this batch
              </button>
              <progress aria-label="Rows imported" value={imported} max={records.length} />
              <span>
                {imported.toLocaleString('en')} of {records.length.toLocaleString('en')}
              </span>
            </>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={problem !== null}
              onClick={() => void run()}
            >
              Import {records.length.toLocaleString('en')} {records.length === 1 ? 'row' : 'rows'}
            </button>
          )}
        </div>
      )}
      {end !== null && <Outcome end={end} names={names} />}

      {records.length > 0 && (
        <figure>
          <figcaption>
            {records.length.toLocaleString('en')} {records.length === 1 ? 'row' : 'rows'}
            {records.length > previewRows && `, the first ${String(previewRows)} shown`}
          </figcaption>
          <div className="grid">
            <table>
              <thead>
                <tr>
                  {names.map((name, index) => (
                    <th key={index} scope="col">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.slice(0, previewRows).map((record) => (
                  <tr key={record.line}>
                    {record.fields.map((field, index) => (
                      <PreviewCell key={index} field={field} emptyAs={emptyAs} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
      )}
    </SidePanel>
  );
}

function PreviewCell({
  field,
  emptyAs,
}: {
  readonly field: SqlValue;
  readonly emptyAs: ImportPlan['emptyAs'];
}) {
  return field === null && emptyAs === 'null' ? <td className="null">NULL</td> : <td>{field}</td>;
}

function Outcome({
  end,
  names,
}: {
  readonly end: ImportEnd & { readonly cancelled: boolean };
  readonly names: readonly SqlValue[];
}) {
  const count = `${end.imported.toLocaleString('en')} ${end.imported === 1 ? 'row' : 'rows'} imported`;
  if (end.failure === null && !end.cancelled) {
    return <p role="status">{count}.</p>;
  }
  const kept =
    end.lastLine === null
      ? 'No row was imported.'
      : `${count}, up to line ${String(end.lastLine)}: they stay in the table.`;
  if (end.failure === null) {
    return <p role="status">Import cancelled. {kept}</p>;
  }
  return (
    <div role="alert">
      <p>{end.failure.message}</p>
      <p>{kept}</p>
      {end.failure.record !== null && (
        <dl className="record">
          {end.failure.record.fields.map((field, index) => (
            <div key={index}>
              <dt>{names[index]}</dt>
              <dd>{field ?? 'nothing'}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
