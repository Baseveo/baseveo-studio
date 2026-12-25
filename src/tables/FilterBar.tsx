import { ListFilter } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';

import type { Column } from '../api/schemas';
import { filterOperators, isValuesFor, operatorsFor, type RowFilter } from './rowQuery';

interface FilterBarProps {
  readonly columns: readonly Column[];
  /** The filters in force. */
  readonly filters: readonly RowFilter[];
  /** Why the rows could not be read, shown next to the filters. */
  readonly error: string | null;
  readonly onChange: (filters: readonly RowFilter[]) => void;
}

/** What to type for the operators whose value has a form of its own. */
const valueHints: Partial<Record<RowFilter['operator'], string>> = {
  like: 'mi* (* stands for any text)',
  ilike: 'mi* (* stands for any text)',
  in: 'one, two, "three, four"',
};

/** Keeps the operator and the value of filter when they suit column, and mends them otherwise. */
function onColumn(filter: RowFilter, column: Column): RowFilter {
  const operators = operatorsFor(column.type);
  return withOperator(
    { ...filter, column: column.name },
    operators.includes(filter.operator) ? filter.operator : (operators[0] ?? 'is'),
    column.type,
  );
}

function withOperator(filter: RowFilter, operator: RowFilter['operator'], type: string): RowFilter {
  const keywords = isValuesFor(type);
  let value = filter.value;
  if (operator === 'is' && !keywords.includes(value)) {
    value = keywords[0] ?? '';
  } else if (operator !== 'is' && filter.operator === 'is') {
    value = '';
  }
  return { ...filter, operator, value };
}

/** The filters of the grid, one line each: they all apply. */
export function FilterBar({ columns, filters, error, onChange }: FilterBarProps) {
  const [lines, setLines] = useState(filters);
  const [applied, setApplied] = useState(filters);
  // Filters changed from outside, by the browser's back button for instance, replace the lines;
  // the ones this bar has just applied leave the lines still being written.
  if (JSON.stringify(applied) !== JSON.stringify(filters)) {
    setApplied(filters);
    setLines(filters);
  }
  const pending = JSON.stringify(lines) !== JSON.stringify(filters);

  function apply(next: readonly RowFilter[]) {
    setApplied(next);
    onChange(next);
  }

  function changeLine(index: number, line: RowFilter) {
    setLines(lines.map((current, position) => (position === index ? line : current)));
  }

  function removeLine(index: number) {
    const removed = JSON.stringify(lines[index]);
    setLines(lines.filter((_line, position) => position !== index));
    // A line that is not applied yet changes nothing on screen.
    const place = filters.findIndex((filter) => JSON.stringify(filter) === removed);
    if (place !== -1) {
      apply(filters.filter((_filter, position) => position !== place));
    }
  }

  function addLine() {
    const column = columns[0];
    if (column !== undefined) {
      setLines([...lines, onColumn({ column: column.name, operator: 'eq', value: '' }, column)]);
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    apply(lines);
  }

  return (
    <form className="filter-bar" aria-label="Filters" onSubmit={submit}>
      {lines.map((line, index) => {
        const column = columns.find((candidate) => candidate.name === line.column);
        const type = column?.type ?? '';
        const operators = operatorsFor(type);
        return (
          // Lines have no identity but their place: every field is controlled.
          <fieldset key={index} aria-label={`Filter ${String(index + 1)}`}>
            <select
              aria-label="Column"
              value={line.column}
              onChange={(event) => {
                const chosen = columns.find((candidate) => candidate.name === event.target.value);
                if (chosen !== undefined) {
                  changeLine(index, onColumn(line, chosen));
                }
              }}
            >
              {column === undefined && <option>{line.column}</option>}
              {columns.map((candidate) => (
                <option key={candidate.name}>{candidate.name}</option>
              ))}
            </select>
            <select
              aria-label="Operator"
              value={line.operator}
              onChange={(event) => {
                const operator = filterOperators.find(
                  (candidate) => candidate.name === event.target.value,
                )?.name;
                if (operator !== undefined) {
                  changeLine(index, withOperator(line, operator, type));
                }
              }}
            >
              {filterOperators
                .filter(({ name }) => operators.includes(name) || name === line.operator)
                .map(({ name, label }) => (
                  <option key={name} value={name}>
                    {label}
                  </option>
                ))}
            </select>
            {line.operator === 'is' ? (
              <select
                aria-label="Value"
                value={line.value}
                onChange={(event) => {
                  changeLine(index, { ...line, value: event.target.value });
                }}
              >
                {[...new Set([...isValuesFor(type), line.value])].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            ) : (
              <input
                aria-label="Value"
                value={line.value}
                placeholder={valueHints[line.operator]}
                onChange={(event) => {
                  changeLine(index, { ...line, value: event.target.value });
                }}
              />
            )}
            <button
              type="button"
              aria-label={`Remove filter ${String(index + 1)}`}
              onClick={() => {
                removeLine(index);
              }}
            >
              Remove
            </button>
          </fieldset>
        );
      })}
      <div className="actions">
        <button type="button" onClick={addLine}>
          <ListFilter size={15} aria-hidden="true" />
          Filter
        </button>
        {lines.length > 0 && (
          <>
            <button type="submit" disabled={!pending}>
              Apply filters
            </button>
            <button
              type="button"
              onClick={() => {
                setLines([]);
                if (filters.length > 0) {
                  apply([]);
                }
              }}
            >
              Clear
            </button>
          </>
        )}
        {error !== null && <p role="alert">{error}</p>}
      </div>
    </form>
  );
}
