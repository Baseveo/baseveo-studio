/**
 * The table view as the tests of the table editor open it, with its filters, sort and page kept
 * in a state instead of the address.
 * @module
 */
import { useState } from 'react';

import type { ApiClient } from '../api/client';
import type { Table } from '../api/schemas';
import { defaultRowQuery } from '../tables/rowQuery';
import { TableView } from '../tables/TableView';

interface OpenTableProps {
  readonly client: ApiClient;
  readonly table: Table;
  readonly onUnsaved?: (unsaved: boolean) => void;
}

/** Table open on its first page, without filters. */
export function OpenTable({ client, table, onUnsaved = () => undefined }: OpenTableProps) {
  const [query, setQuery] = useState(defaultRowQuery);
  return (
    <TableView
      client={client}
      schema="public"
      table={table}
      query={query}
      onQueryChange={setQuery}
      onUnsaved={onUnsaved}
      onStructureChanged={() => Promise.resolve(null)}
    />
  );
}
