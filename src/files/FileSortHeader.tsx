import type { ReactNode } from 'react';

import type { ObjectOrder, ObjectSort } from '../api/client';

interface FileSortHeaderProps {
  readonly by: ObjectSort;
  readonly order: ObjectOrder;
  readonly onSort: (order: ObjectOrder) => void;
  readonly children: ReactNode;
}

/** A column header that sorts the files: ascending first, then the other way at each click. */
export function FileSortHeader({ by, order, onSort, children }: FileSortHeaderProps) {
  const direction = order.sort === by ? order.direction : undefined;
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
        onClick={() => {
          onSort({ sort: by, direction: direction === 'asc' ? 'desc' : 'asc' });
        }}
      >
        {children}
        {direction !== undefined && (
          <span aria-hidden="true"> {direction === 'asc' ? '↑' : '↓'}</span>
        )}
      </button>
    </th>
  );
}
