/**
 * What the grid shows of a table: filters, sort and page. The state is written in the address, so
 * that a view of a table can be shared, and in the query of the rest service, which applies it.
 * @module
 */
import type { Column, Table } from '../api/schemas';
import { typeFamily, type TypeFamily } from './columnTypes';

/** The operators of the filter bar, under their name in the rest service. */
export const filterOperators = [
  { name: 'eq', label: 'equals' },
  { name: 'neq', label: 'differs from' },
  { name: 'gt', label: 'greater than' },
  { name: 'gte', label: 'at least' },
  { name: 'lt', label: 'less than' },
  { name: 'lte', label: 'at most' },
  { name: 'like', label: 'like' },
  { name: 'ilike', label: 'like, any case' },
  { name: 'in', label: 'in the list' },
  { name: 'is', label: 'is' },
] as const;

/** A comparison of the filter bar. */
export type FilterOperator = (typeof filterOperators)[number]['name'];

/** A condition on one column. The value is what the user typed; Postgres converts it. */
export interface RowFilter {
  readonly column: string;
  readonly operator: FilterOperator;
  readonly value: string;
}

/** A column the rows are sorted by. */
export interface SortKey {
  readonly column: string;
  readonly direction: 'asc' | 'desc';
}

/** Page sizes the grid offers. */
export const pageSizes = [25, 50, 100, 500] as const;

/** Filters, all of which must hold, sort and page of the grid. */
export interface RowQuery {
  readonly filters: readonly RowFilter[];
  readonly order: readonly SortKey[];
  readonly pageSize: (typeof pageSizes)[number];
  /** 1-based page number. */
  readonly page: number;
}

/** What a table opens on. */
export const defaultRowQuery: RowQuery = { filters: [], order: [], pageSize: 50, page: 1 };

const comparisons = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'] as const;

const familyOperators = {
  number: [...comparisons, 'in', 'is'],
  date: [...comparisons, 'in', 'is'],
  text: [...comparisons, 'like', 'ilike', 'in', 'is'],
  boolean: ['eq', 'neq', 'is'],
  uuid: ['eq', 'neq', 'in', 'is'],
  json: ['is'],
  array: ['eq', 'neq', 'is'],
  other: ['eq', 'neq', 'in', 'is'],
} as const satisfies Record<TypeFamily, readonly FilterOperator[]>;

/** The operators that make sense on a column of type. */
export function operatorsFor(type: string): readonly FilterOperator[] {
  return familyOperators[typeFamily(type)];
}

/** The values "is" accepts on a column of type: true and false are for booleans only. */
export function isValuesFor(type: string): readonly string[] {
  return typeFamily(type) === 'boolean' ? ['null', 'true', 'false'] : ['null'];
}

/** Names the rest service reads as something other than a filter on the column so named. */
const reservedParameters = new Set([
  'select',
  'order',
  'limit',
  'offset',
  'or',
  'and',
  'not.or',
  'not.and',
]);

function quoted(value: string): string {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

/** Splits "a, b, "c, d"" on the commas outside double quotes; "" in quotes is one quote. */
export function splitList(text: string): string[] {
  const values: string[] = [];
  const pattern = /\s*(?:"((?:[^"]|"")*)"\s*|([^,]*))(,|$)/gy;
  let match = pattern.exec(text);
  while (match !== null) {
    values.push(match[1]?.replaceAll('""', '"') ?? match[2]?.trim() ?? '');
    if (match[3] !== ',') {
      break;
    }
    match = pattern.exec(text);
  }
  return values;
}

/** The query parameter of filter, for the rest service. */
export function filterParameter(filter: RowFilter): readonly [name: string, value: string] {
  const reserved = reservedParameters.has(filter.column);
  let value = filter.value;
  if (filter.operator === 'in') {
    value = `(${splitList(filter.value).map(quoted).join(',')})`;
  } else if (reserved && filter.operator !== 'is') {
    value = quoted(filter.value);
  }
  return reserved
    ? ['and', `(${filter.column}.${filter.operator}.${value})`]
    : [filter.column, `${filter.operator}.${value}`];
}

/** Whether the rest service can sort by column: its order list has no quoting. */
export function canSortBy(column: Column): boolean {
  return !/[.,]|->|^\s|\s$/.test(column.name) && column.type !== 'json';
}

/** The sort of the request: the user's, then the primary key, so that pages stay stable. */
export function stableOrder(
  order: readonly SortKey[],
  primaryKey: readonly string[],
): readonly SortKey[] {
  const sorted = new Set(order.map((key) => key.column));
  return [
    ...order,
    ...primaryKey
      .filter((column) => !sorted.has(column))
      .map((column) => ({ column, direction: 'asc' as const })),
  ];
}

/**
 * The sort that reads a whole table page by page: without a primary key, every column that has an
 * order takes part, so that no row is read twice or missed.
 */
export function completeOrder(order: readonly SortKey[], table: Table): readonly SortKey[] {
  return stableOrder(
    order,
    table.primary_key.length > 0
      ? table.primary_key
      : table.columns
          .filter((column) => canSortBy(column) && orderedFamilies.has(typeFamily(column.type)))
          .map((column) => column.name),
  );
}

const orderedFamilies: ReadonlySet<TypeFamily> = new Set([
  'number',
  'date',
  'text',
  'boolean',
  'uuid',
]);

/**
 * The select list that reads the columns JavaScript would alter as Postgres writes them: a json
 * document would lose the digits of its numbers, and a jsonb null would look like a missing value.
 * The same goes for their arrays. Undefined, for every column as it is, when there is none or when a name cannot go in the list.
 */
export function selectList(columns: readonly Column[]): string | undefined {
  const asText = (column: Column) =>
    ['json', 'other'].includes(typeFamily(column.type.replace(/(\[\])+$/, '')));
  if (!columns.some(asText) || columns.some((column) => /[,():!]|->|^\s|\s$/.test(column.name))) {
    return undefined;
  }
  return columns.map((column) => (asText(column) ? `${column.name}::text` : column.name)).join(',');
}

/** The sort after a click on column: ascending, descending, then none; adding keeps the others. */
export function toggleSort(
  order: readonly SortKey[],
  column: string,
  adding: boolean,
): readonly SortKey[] {
  const current = order.find((key) => key.column === column);
  const next: SortKey | null =
    current === undefined
      ? { column, direction: 'asc' }
      : current.direction === 'asc'
        ? { column, direction: 'desc' }
        : null;
  if (!adding) {
    return next === null ? [] : [next];
  }
  if (current === undefined) {
    return [...order, { column, direction: 'asc' }];
  }
  return order.flatMap((key) => (key !== current ? [key] : next === null ? [] : [next]));
}

/** Escapes the separators of the address in a column name; URLSearchParams escapes the rest. */
function escapeName(name: string): string {
  return name.replace(
    /[%:.,]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function unescapeName(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/** The query string of query in the address, without "?"; empty for the default one. */
export function writeRowQuery(query: RowQuery): string {
  const parameters = new URLSearchParams();
  for (const filter of query.filters) {
    parameters.append('filter', `${escapeName(filter.column)}:${filter.operator}:${filter.value}`);
  }
  if (query.order.length > 0) {
    parameters.set(
      'order',
      query.order.map((key) => `${escapeName(key.column)}.${key.direction}`).join(','),
    );
  }
  if (query.pageSize !== defaultRowQuery.pageSize) {
    parameters.set('rows', String(query.pageSize));
  }
  if (query.page > 1) {
    parameters.set('page', String(query.page));
  }
  // Spelled out where a query allows it, so that the address stays readable.
  return parameters.toString().replaceAll('%3A', ':').replaceAll('%2C', ',').replaceAll('%40', '@');
}

function readFilter(text: string): RowFilter[] {
  const [name = '', operatorName, ...value] = text.split(':');
  const column = unescapeName(name);
  const operator = filterOperators.find((known) => known.name === operatorName)?.name;
  return column === null || column === '' || operator === undefined
    ? []
    : [{ column, operator, value: value.join(':') }];
}

function readSortKey(text: string): SortKey[] {
  const [name = '', direction = 'asc'] = text.split('.');
  const column = unescapeName(name);
  return column === null || column === '' || (direction !== 'asc' && direction !== 'desc')
    ? []
    : [{ column, direction }];
}

/** Reads the query string of an address; what it cannot read is left out. */
export function parseRowQuery(search: string): RowQuery {
  const parameters = new URLSearchParams(search);
  const page = Number(parameters.get('page'));
  return {
    filters: parameters.getAll('filter').flatMap(readFilter),
    order: (parameters.get('order') ?? '').split(',').flatMap(readSortKey),
    pageSize:
      pageSizes.find((size) => String(size) === parameters.get('rows')) ?? defaultRowQuery.pageSize,
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}
