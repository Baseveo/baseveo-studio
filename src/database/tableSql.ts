/**
 * The SQL that creates and changes tables. Studio shows it before it runs, so that what changes in
 * the database is plain to read and can be copied into a migration. Names are quoted; types,
 * defaults and conditions are SQL that the user writes, and stay as written.
 * @module
 */
import type { Column, ReferentialAction } from '../api/schemas';
import { qualifiedName, quoteIdentifier } from './sql';

/** The types offered for a column; any other can be typed. */
export const commonTypes = [
  'text',
  'varchar',
  'int2',
  'int4',
  'int8',
  'numeric',
  'float8',
  'bool',
  'uuid',
  'date',
  'time',
  'timestamptz',
  'jsonb',
  'json',
  'bytea',
] as const;

/** A column as its form fills it in. */
export interface ColumnDraft {
  readonly name: string;
  readonly type: string;
  /** SQL expression; empty means no default. */
  readonly default: string;
  readonly nullable: boolean;
}

/** A column of a new table, or added to one. */
export interface NewColumnDraft extends ColumnDraft {
  /** Numbered by Postgres: generated always as identity. */
  readonly identity: boolean;
  readonly primaryKey: boolean;
  readonly unique: boolean;
}

/** A table as its form fills it in. */
export interface TableDraft {
  readonly name: string;
  readonly columns: readonly NewColumnDraft[];
  readonly rowLevelSecurity: boolean;
  readonly realtime: boolean;
}

/** A reference to the key of another table, as its form fills it in. */
export interface ForeignKeyDraft {
  readonly columns: readonly string[];
  readonly referencedSchema: string;
  readonly referencedTable: string;
  readonly referencedColumns: readonly string[];
  readonly onDelete: ReferentialAction;
  readonly onUpdate: ReferentialAction;
}

/** SQL written by the user; a comment in it must not hide what follows. */
function written(sql: string): string {
  const trimmed = sql.trim();
  return trimmed.includes('--') ? `${trimmed}\n` : trimmed;
}

function nameList(names: readonly string[]): string {
  return `(${names.map(quoteIdentifier).join(', ')})`;
}

function columnSql(column: NewColumnDraft, inlineKey: boolean): string {
  return [
    quoteIdentifier(column.name),
    written(column.type),
    column.identity && 'generated always as identity',
    !column.identity && column.default.trim() !== '' && `default ${written(column.default)}`,
    // Both say NOT NULL already.
    !column.nullable && !column.primaryKey && !column.identity && 'not null',
    inlineKey && column.primaryKey && 'primary key',
    column.unique && !(inlineKey && column.primaryKey) && 'unique',
  ]
    .filter((part) => part !== false)
    .join(' ');
}

/** Creates a table, with row level security and Realtime when draft asks for them. */
export function createTableSql(schema: string, draft: TableDraft): string {
  const key = draft.columns.filter((column) => column.primaryKey).map((column) => column.name);
  const lines = draft.columns.map((column) => `  ${columnSql(column, key.length === 1)}`);
  if (key.length > 1) {
    lines.push(`  primary key ${nameList(key)}`);
  }
  return [
    `create table ${qualifiedName(schema, draft.name)} (\n${lines.join(',\n')}\n);`,
    ...(draft.rowLevelSecurity ? [rowLevelSecuritySql(schema, draft.name, true)] : []),
    ...(draft.realtime ? [realtimeSql(schema, draft.name, true)] : []),
  ].join('\n');
}

/** Turns row level security on or off for schema.table. */
export function rowLevelSecuritySql(schema: string, table: string, enabled: boolean): string {
  return `alter table ${qualifiedName(schema, table)} ${enabled ? 'enable' : 'disable'} row level security;`;
}

/** Makes Realtime broadcast the changes of schema.table, or stops it. */
export function realtimeSql(schema: string, table: string, enabled: boolean): string {
  return `alter publication baseveo_realtime ${enabled ? 'add' : 'drop'} table ${qualifiedName(schema, table)};`;
}

/** Gives another name to a table. */
export function renameTableSql(schema: string, table: string, name: string): string {
  return `alter table ${qualifiedName(schema, table)} rename to ${quoteIdentifier(name)};`;
}

/** Deletes a table and its rows. Postgres refuses when something else depends on it. */
export function dropTableSql(schema: string, table: string): string {
  return `drop table ${qualifiedName(schema, table)};`;
}

/** Adds a column to a table. */
export function addColumnSql(schema: string, table: string, column: NewColumnDraft): string {
  return `alter table ${qualifiedName(schema, table)} add column ${columnSql(column, true)};`;
}

/** Deletes a column and its values. */
export function dropColumnSql(schema: string, table: string, column: string): string {
  return `alter table ${qualifiedName(schema, table)} drop column ${quoteIdentifier(column)};`;
}

/**
 * Turns column into draft, by the changes it needs; empty when there is none. using is the
 * expression that converts the values to a new type, when Postgres does not do it alone.
 */
export function changeColumnSql(
  schema: string,
  table: string,
  column: Column,
  draft: ColumnDraft,
  using: string,
): string {
  const name = quoteIdentifier(column.name);
  const newDefault = draft.default.trim();
  const newType = draft.type.trim() !== column.type;
  const changes: string[] = [];
  if (newType) {
    // The old default may have no conversion to the new type.
    if (column.default !== null) {
      changes.push(`alter column ${name} drop default`);
    }
    const conversion = using.trim() === '' ? '' : ` using ${written(using)}`;
    changes.push(`alter column ${name} type ${written(draft.type)}${conversion}`);
  }
  if (newDefault !== '' && (newType || newDefault !== column.default)) {
    changes.push(`alter column ${name} set default ${written(newDefault)}`);
  } else if (newDefault === '' && column.default !== null && !newType) {
    changes.push(`alter column ${name} drop default`);
  }
  if (draft.nullable !== column.nullable) {
    changes.push(`alter column ${name} ${draft.nullable ? 'drop' : 'set'} not null`);
  }
  const target = `alter table ${qualifiedName(schema, table)}`;
  const statements = changes.length === 0 ? [] : [`${target}\n  ${changes.join(',\n  ')};`];
  if (draft.name !== column.name) {
    statements.push(`${target} rename column ${name} to ${quoteIdentifier(draft.name)};`);
  }
  return statements.join('\n');
}

/** The length of a varchar type: Infinity without a limit, and null for another type. */
function varcharLength(type: string): number | null {
  const normalized = type.trim().toLowerCase();
  if (normalized === 'text') {
    return Infinity;
  }
  const match = /^(?:character varying|varchar)(?:\s*\((\d+)\))?$/.exec(normalized);
  return match === null ? null : match[1] === undefined ? Infinity : Number(match[1]);
}

/**
 * Whether a change of type converts the values, which can lose some of them. A text that only
 * gets more room is left as it is.
 */
export function rewritesValues(from: string, to: string): boolean {
  const before = varcharLength(from);
  const after = varcharLength(to);
  return from !== to.trim() && (before === null || after === null || after < before);
}

/** Replaces the primary key, named current when there is one; no column means no key. */
export function primaryKeySql(
  schema: string,
  table: string,
  current: string | null,
  columns: readonly string[],
): string {
  const changes = [
    ...(current === null ? [] : [`drop constraint ${quoteIdentifier(current)}`]),
    ...(columns.length === 0 ? [] : [`add primary key ${nameList(columns)}`]),
  ];
  return `alter table ${qualifiedName(schema, table)}\n  ${changes.join(',\n  ')};`;
}

function addConstraint(schema: string, table: string, name: string, definition: string): string {
  // Postgres names the constraint when the user does not.
  const named = name.trim() === '' ? '' : `constraint ${quoteIdentifier(name.trim())} `;
  return `alter table ${qualifiedName(schema, table)} add ${named}${definition};`;
}

/** Refuses two rows with the same values in columns. */
export function addUniqueSql(
  schema: string,
  table: string,
  name: string,
  columns: readonly string[],
): string {
  return addConstraint(schema, table, name, `unique ${nameList(columns)}`);
}

/** Refuses the rows that do not satisfy expression. */
export function addCheckSql(
  schema: string,
  table: string,
  name: string,
  expression: string,
): string {
  return addConstraint(schema, table, name, `check (${written(expression)})`);
}

/** Makes columns reference the key of another table. */
export function addForeignKeySql(
  schema: string,
  table: string,
  name: string,
  draft: ForeignKeyDraft,
): string {
  return addConstraint(
    schema,
    table,
    name,
    `foreign key ${nameList(draft.columns)}\n  references ${qualifiedName(
      draft.referencedSchema,
      draft.referencedTable,
    )} ${nameList(draft.referencedColumns)}\n  on delete ${draft.onDelete} on update ${draft.onUpdate}`,
  );
}

/** Removes a key or a condition. */
export function dropConstraintSql(schema: string, table: string, name: string): string {
  return `alter table ${qualifiedName(schema, table)} drop constraint ${quoteIdentifier(name)};`;
}
