/**
 * How Studio writes SQL: names are quoted here and nowhere else, and values travel as parameters.
 * @module
 */

/** A value in the text form Postgres reads for its type, or null for NULL. */
export type SqlValue = string | null;

/** Values by column name. */
export type SqlValues = Readonly<Record<string, SqlValue>>;

/** A statement and the values of $1, $2, …, as the meta service runs it. */
export interface Statement {
  readonly query: string;
  readonly params: readonly SqlValue[];
}

/** Quotes a name for SQL, so that any name, mixed case and quotes included, stays one name. */
export function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/** The quoted name of a table with its schema. */
export function qualifiedName(schema: string, table: string): string {
  return `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
}

const escapes: Readonly<Record<string, string>> = {
  '\\': '\\\\',
  '\n': '\\n',
  '\r': '\\r',
};

/**
 * Writes a value as an SQL literal, on one line, for a script that has no parameters. A backslash
 * goes in an escape string, which reads the same whatever standard_conforming_strings says.
 */
export function quoteLiteral(value: SqlValue): string {
  if (value === null) {
    return 'NULL';
  }
  const quoted = value.replaceAll("'", "''");
  const escaped = quoted.replace(/[\\\n\r]/g, (character) => escapes[character] ?? character);
  return escaped === quoted ? `'${quoted}'` : `E'${escaped}'`;
}

/** Writes an array as a Postgres literal; nested arrays are its other dimensions. */
export function arrayLiteral(values: readonly unknown[], elementsAreJson = false): string {
  const elements = values.map((value) => {
    if (value === null || value === undefined) {
      return 'NULL';
    }
    if (Array.isArray(value) && !elementsAreJson) {
      return arrayLiteral(value);
    }
    const text = typeof value === 'string' && !elementsAreJson ? value : JSON.stringify(value);
    // Always in quotes, so that a comma, a brace, an empty text or the word NULL stays a value.
    return `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
  });
  return `{${elements.join(',')}}`;
}

/** Adds the values of a WHERE clause on key to params, and returns the clause. */
function whereKey(key: SqlValues, params: SqlValue[]): string {
  return Object.entries(key)
    .map(([column, value]) => {
      params.push(value);
      return `${quoteIdentifier(column)} = $${String(params.length)}`;
    })
    .join(' AND ');
}

/** What an INSERT may add. */
export interface InsertOptions {
  /** Gives the row back, with the defaults that Postgres filled in. */
  readonly returning?: boolean;
  /** Keeps the values given to identity columns, even those GENERATED ALWAYS. */
  readonly keepIdentity?: boolean;
}

/** Inserts one row; a column left out takes its default. */
export function insertStatement(
  schema: string,
  table: string,
  values: SqlValues,
  { returning = false, keepIdentity = false }: InsertOptions = {},
): Statement {
  const target = `INSERT INTO ${qualifiedName(schema, table)}`;
  const end = returning ? ' RETURNING *' : '';
  const columns = Object.keys(values);
  if (columns.length === 0) {
    return { query: `${target} DEFAULT VALUES${end}`, params: [] };
  }
  const places = columns.map((_column, index) => `$${String(index + 1)}`).join(', ');
  const identity = keepIdentity ? ' OVERRIDING SYSTEM VALUE' : '';
  return {
    query: `${target} (${columns.map(quoteIdentifier).join(', ')})${identity} VALUES (${places})${end}`,
    params: Object.values(values),
  };
}

/** Changes the row whose primary key is key. */
export function updateStatement(
  schema: string,
  table: string,
  key: SqlValues,
  values: SqlValues,
): Statement {
  const params = Object.values(values);
  const changes = Object.keys(values).map(
    (column, index) => `${quoteIdentifier(column)} = $${String(index + 1)}`,
  );
  return {
    query: `UPDATE ${qualifiedName(schema, table)} SET ${changes.join(', ')} WHERE ${whereKey(key, params)}`,
    params,
  };
}

/** Deletes the row whose primary key is key. */
export function deleteStatement(schema: string, table: string, key: SqlValues): Statement {
  const params: SqlValue[] = [];
  return {
    query: `DELETE FROM ${qualifiedName(schema, table)} WHERE ${whereKey(key, params)}`,
    params,
  };
}
