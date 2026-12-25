import type { QueryResult } from '../api/schemas';

/** The rows of a statement, or its command when it returns none. */
export function ResultTable({ result }: { readonly result: QueryResult }) {
  return (
    <figure className="result">
      <figcaption>
        {result.command}
        {result.truncated && ` (only the first ${String(result.rows.length)} rows are shown)`}
      </figcaption>
      {result.columns.length > 0 && (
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
      )}
    </figure>
  );
}
