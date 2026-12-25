import type { Column } from '../api/schemas';
import { canSortBy, toggleSort, type SortKey } from './rowQuery';

interface SortHeaderProps {
  readonly column: Column;
  readonly order: readonly SortKey[];
  readonly onSort: (order: readonly SortKey[]) => void;
}

/** A column's header: a click sorts by it, Shift and a click adds it to the sort. */
export function SortHeader({ column, order, onSort }: SortHeaderProps) {
  const rank = order.findIndex((key) => key.column === column.name);
  const direction = order[rank]?.direction;
  const label = (
    <>
      {column.name} <small>{column.type}</small>
    </>
  );
  if (!canSortBy(column)) {
    return <th scope="col">{label}</th>;
  }
  return (
    <th
      scope="col"
      aria-sort={
        direction === undefined ? undefined : direction === 'asc' ? 'ascending' : 'descending'
      }
    >
      <button
        type="button"
        className="sort"
        title="Sort; Shift and a click sorts by several columns"
        onClick={(event) => {
          onSort(toggleSort(order, column.name, event.shiftKey));
        }}
      >
        {label}
        {direction !== undefined && (
          <span aria-hidden="true">
            {direction === 'asc' ? '↑' : '↓'}
            {order.length > 1 && rank + 1}
          </span>
        )}
      </button>
    </th>
  );
}
