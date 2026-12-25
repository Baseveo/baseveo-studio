/**
 * Catalog entries shared by the Studio tests.
 * @module
 */
import type { Column, Table } from '../api/schemas';

/** A nullable text column, with overrides. */
export function column(name: string, type = 'text', overrides: Partial<Column> = {}): Column {
  return {
    name,
    type,
    nullable: true,
    default: null,
    identity: false,
    generated: false,
    ...overrides,
  };
}

/** The todos table: identity key, title, done flag. */
export const todosTable: Table = {
  name: 'todos',
  kind: 'table',
  row_level_security: true,
  estimated_rows: 2,
  primary_key: ['id'],
  columns: [
    column('id', 'bigint', { nullable: false, identity: true }),
    column('title', 'text', { nullable: false }),
    column('done', 'boolean'),
  ],
  foreign_keys: [],
  unique_constraints: [],
  constraints: [{ name: 'todos_pkey', type: 'primary_key', definition: 'PRIMARY KEY (id)' }],
  realtime: false,
};
