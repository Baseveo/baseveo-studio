/**
 * What Studio needs to know of a Postgres type: how to filter it, edit it and write it.
 * @module
 */

/** Families of types that the table editor treats alike. */
export type TypeFamily =
  'number' | 'date' | 'text' | 'boolean' | 'uuid' | 'json' | 'array' | 'other';

const families: Readonly<Record<string, TypeFamily>> = {
  smallint: 'number',
  integer: 'number',
  bigint: 'number',
  numeric: 'number',
  real: 'number',
  'double precision': 'number',
  date: 'date',
  time: 'date',
  'time without time zone': 'date',
  'time with time zone': 'date',
  timestamp: 'date',
  'timestamp without time zone': 'date',
  'timestamp with time zone': 'date',
  interval: 'date',
  text: 'text',
  character: 'text',
  'character varying': 'text',
  citext: 'text',
  boolean: 'boolean',
  uuid: 'uuid',
  json: 'json',
  jsonb: 'json',
};

/** The family of type, as the catalog writes it: "numeric(10,2)", "timestamp(3) with time zone". */
export function typeFamily(type: string): TypeFamily {
  if (type.endsWith('[]')) {
    return 'array';
  }
  return families[type.replace(/\([^)]*\)/, '')] ?? 'other';
}
