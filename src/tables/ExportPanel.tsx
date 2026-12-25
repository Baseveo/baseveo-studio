import { useEffect, useRef, useState } from 'react';

import { ApiError, errorMessage, type ApiClient } from '../api/client';
import type { Row, Table } from '../api/schemas';
import { saveWithLink } from '../files/saveWithLink';
import {
  exportHeader,
  exportRows,
  maxExportRows,
  readEveryRow,
  type ExportFormat,
} from './rowExport';
import type { RowQuery } from './rowQuery';
import { SidePanel } from './SidePanel';

interface ExportPanelProps {
  readonly client: ApiClient;
  readonly schema: string;
  readonly table: Table;
  /** The filters and sort in force, which the export follows. */
  readonly query: RowQuery;
  readonly selectedRows: readonly Row[];
  /** Whether edits wait to be saved: the export leaves them out. */
  readonly unsaved: boolean;
  readonly onClose: () => void;
  /** Saves the file on the user's machine; replaced in tests. */
  readonly saveFile?: (contents: Blob, name: string) => void;
}

const formats = [
  { format: 'csv', label: 'CSV', type: 'text/csv' },
  { format: 'sql', label: 'SQL (one INSERT per row)', type: 'application/sql' },
] as const satisfies readonly { format: ExportFormat; label: string; type: string }[];

/** Makes a file of the selected rows, or of all those that the filters keep. */
export function ExportPanel({
  client,
  schema,
  table,
  query,
  selectedRows,
  unsaved,
  onClose,
  saveFile = saveWithLink,
}: ExportPanelProps) {
  const [scope, setScope] = useState<'selected' | 'all'>(
    selectedRows.length > 0 ? 'selected' : 'all',
  );
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{ role: 'alert' | 'status'; text: string } | null>(null);
  const running = useRef<AbortController | null>(null);
  const onlySelected = scope === 'selected' && selectedRows.length > 0;

  // Closing the panel stops the requests.
  useEffect(() => () => running.current?.abort(), []);

  async function run() {
    const request = new AbortController();
    running.current = request;
    const parts = [exportHeader(format, table)];
    let count = 0;
    const add = (rows: readonly Row[], total: number | null) => {
      parts.push(exportRows(format, schema, table, rows));
      count += rows.length;
      setProgress(
        `${count.toLocaleString('en')}${total === null ? '' : ` of ${total.toLocaleString('en')}`} rows read`,
      );
    };
    setMessage(null);
    setProgress('Counting the rows…');
    try {
      if (onlySelected) {
        add(selectedRows, selectedRows.length);
      } else {
        const end = await readEveryRow(client, table, query, request.signal, add);
        if (end.kind === 'too-many') {
          setMessage({
            role: 'alert',
            text: `This table has ${end.total.toLocaleString('en')} rows to export, and Studio exports at most ${maxExportRows.toLocaleString('en')}. Add filters, or use baseveo db dump --data-only or pg_dump.`,
          });
          return;
        }
      }
      // An answer may have come in while the export was being cancelled.
      if (!request.signal.aborted) {
        const type = formats.find((known) => known.format === format)?.type ?? '';
        saveFile(new Blob(parts, { type }), `${table.name}.${format}`);
        setMessage({
          role: 'status',
          text: `${count.toLocaleString('en')} ${count === 1 ? 'row' : 'rows'} exported.`,
        });
      }
    } catch (caught) {
      setMessage(
        caught instanceof ApiError && caught.code === 'cancelled'
          ? { role: 'status', text: 'Export cancelled: no file was made.' }
          : { role: 'alert', text: errorMessage(caught) },
      );
    } finally {
      running.current = null;
      setProgress(null);
    }
  }

  return (
    <SidePanel title={`Export ${table.name}`} onClose={onClose}>
      <fieldset disabled={progress !== null}>
        <legend>Rows</legend>
        {selectedRows.length > 0 && (
          <label className="checkbox">
            <input
              type="radio"
              name="export-scope"
              checked={onlySelected}
              onChange={() => {
                setScope('selected');
              }}
            />
            Selected rows ({selectedRows.length})
          </label>
        )}
        <label className="checkbox">
          <input
            type="radio"
            name="export-scope"
            checked={!onlySelected}
            onChange={() => {
              setScope('all');
            }}
          />
          All rows matching the filters
        </label>
      </fieldset>
      <fieldset disabled={progress !== null}>
        <legend>Format</legend>
        {formats.map((known) => (
          <label key={known.format} className="checkbox">
            <input
              type="radio"
              name="export-format"
              checked={format === known.format}
              onChange={() => {
                setFormat(known.format);
              }}
            />
            {known.label}
          </label>
        ))}
      </fieldset>
      {unsaved && <p className="warning">The changes that are not saved are left out.</p>}
      <div className="actions">
        {progress === null ? (
          <button type="button" className="primary" onClick={() => void run()}>
            Download
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              running.current?.abort();
            }}
          >
            Cancel
          </button>
        )}
      </div>
      {progress !== null && <p role="status">{progress}</p>}
      {message !== null && <p role={message.role}>{message.text}</p>}
    </SidePanel>
  );
}
