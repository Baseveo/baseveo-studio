import { useState } from 'react';

import type { QueryResult } from '../api/schemas';
import { saveWithLink } from '../files/saveWithLink';
import { Menu } from './Menu';
import { ResultChart } from './ResultChart';
import { resultFormats, writeResult, type ResultFormat } from './resultExport';

interface ResultViewProps {
  readonly result: QueryResult;
  /** Copies text to the clipboard; replaced in tests. */
  readonly copyText?: (text: string) => Promise<void>;
  /** Saves a file; replaced in tests. */
  readonly saveFile?: (contents: Blob, name: string) => void;
}

const copyChoices = resultFormats.map(({ format, label }) => ({ value: format, label }));
const fileChoices = copyChoices.filter(({ value }) => value !== 'markdown');

/** The rows of a statement as a table or a chart, or its command when it returns none. */
export function ResultView({
  result,
  copyText = (text) => navigator.clipboard.writeText(text),
  saveFile = saveWithLink,
}: ResultViewProps) {
  const [charted, setCharted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function copy(format: ResultFormat) {
    try {
      await copyText(writeResult(result, format));
      setNotice('Copied.');
    } catch {
      setNotice('The clipboard is not available: use Download.');
    }
  }

  function download(format: ResultFormat) {
    const type = resultFormats.find((known) => known.format === format)?.type ?? 'text/plain';
    saveFile(new Blob([writeResult(result, format)], { type }), `result.${format}`);
    setNotice(null);
  }

  return (
    <figure className="result">
      <figcaption>
        {result.command}
        {result.truncated && ` (only the first ${String(result.rows.length)} rows are shown)`}
      </figcaption>
      {result.columns.length > 0 && (
        <>
          <div className="actions">
            <button
              type="button"
              aria-pressed={charted}
              onClick={() => {
                setCharted(!charted);
              }}
            >
              Chart
            </button>
            <Menu label="Copy as" items={copyChoices} onChoose={(format) => void copy(format)} />
            <Menu label="Download" items={fileChoices} onChoose={download} />
            {notice !== null && <span role="status">{notice}</span>}
          </div>
          {charted ? <ResultChart result={result} /> : <ResultTable result={result} />}
        </>
      )}
    </figure>
  );
}

function ResultTable({ result }: { readonly result: QueryResult }) {
  return (
    <div className="grid">
      <table>
        <thead>
          <tr>
            {result.columns.map((column, index) => (
              <th key={index} scope="col">
                {column.name} <small>{column.type}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((value, columnIndex) => (
                <td key={columnIndex} className={value === null ? 'null' : undefined}>
                  {value ?? 'NULL'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
