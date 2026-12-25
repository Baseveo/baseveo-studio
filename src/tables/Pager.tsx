import { pageSizes, type RowQuery } from './rowQuery';
import type { ShownRows } from './useRows';

interface PagerProps {
  readonly shown: ShownRows;
  readonly query: RowQuery;
  readonly loading: boolean;
  readonly onChange: (query: RowQuery) => void;
}

/** Which rows are on screen, the way to the others, and how many at a time. */
export function Pager({ shown, query, loading, onChange }: PagerProps) {
  const { rows, offset, total } = shown;
  return (
    <nav aria-label="Pages" className="pages">
      <button
        type="button"
        disabled={query.page === 1 || loading}
        onClick={() => {
          onChange({ ...query, page: query.page - 1 });
        }}
      >
        Previous
      </button>
      <span>
        {rows.length === 0
          ? 'No rows'
          : `Rows ${(offset + 1).toLocaleString('en')}–${(offset + rows.length).toLocaleString('en')}`}
        {/* The count is exact for a small table and the planner's estimate for a large one. */}
        {total !== null &&
          ` of about ${Math.max(total, offset + rows.length).toLocaleString('en')}`}
      </span>
      <button
        type="button"
        disabled={rows.length < query.pageSize || loading}
        onClick={() => {
          onChange({ ...query, page: query.page + 1 });
        }}
      >
        Next
      </button>
      <label>
        Rows per page
        <select
          value={query.pageSize}
          onChange={(event) => {
            const pageSize = pageSizes.find((size) => String(size) === event.target.value);
            if (pageSize !== undefined) {
              onChange({ ...query, pageSize, page: 1 });
            }
          }}
        >
          {pageSizes.map((size) => (
            <option key={size}>{size}</option>
          ))}
        </select>
      </label>
    </nav>
  );
}
