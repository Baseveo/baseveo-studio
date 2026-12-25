/**
 * What the SQL editor completes: keywords, schemas, tables and views, and the columns of the
 * tables that the statement names. The names come from the catalog of the meta service.
 * @module
 */
import {
  CompletionContext,
  type Completion,
  type CompletionResult,
  type CompletionSource,
} from '@codemirror/autocomplete';
import {
  keywordCompletionSource,
  PostgreSQL,
  schemaCompletionSource,
  type SQLNamespace,
} from '@codemirror/lang-sql';
import { syntaxTree } from '@codemirror/language';

import type { Table } from '../api/schemas';
import { quoteIdentifier } from '../database/sql';
import { isWord, nameOf, splitStatements, tokenize, type Token } from './tokens';

/** The tables and views of each schema. */
export type Catalog = Readonly<Record<string, readonly Table[]>>;

/** Words that Postgres does not take as a name of a table or column without quotes. */
const reservedWords = new Set(
  (
    'all analyse analyze and any array as asc asymmetric authorization binary both case cast check ' +
    'collate collation column concurrently constraint create cross current_catalog current_date ' +
    'current_role current_schema current_time current_timestamp current_user default deferrable ' +
    'desc distinct do else end except false fetch for foreign freeze from full grant group having ' +
    'ilike in initially inner intersect into is isnull join lateral leading left like limit ' +
    'localtime localtimestamp natural not notnull null offset on only or order outer overlaps ' +
    'placing primary references returning right select session_user similar some symmetric ' +
    'system_user table tablesample then to trailing true union unique user using variadic verbose ' +
    'when where window with'
  ).split(' '),
);

/** A name as it must be written in a script: in quotes only when Postgres needs them. */
export function writtenName(name: string): string {
  return /^[a-z_][a-z0-9_]*$/.test(name) && !reservedWords.has(name) ? name : quoteIdentifier(name);
}

function nameCompletion(name: string, type: string, detail?: string): Completion {
  const written = writtenName(name);
  return {
    label: name,
    type,
    ...(written === name ? {} : { apply: written }),
    ...(detail === undefined ? {} : { detail }),
  };
}

function columnCompletions(table: Table): Completion[] {
  return table.columns.map((column) => nameCompletion(column.name, 'property', column.type));
}

/** The catalog in the shape CodeMirror completes names from, where a dot separates names. */
export function completionSchema(catalog: Catalog): SQLNamespace {
  const key = (name: string) => name.replaceAll('.', '\\.');
  return Object.fromEntries(
    Object.entries(catalog).map(([schema, tables]) => [
      key(schema),
      {
        // After the tables of the default schema, which are asked for more often.
        self: { ...nameCompletion(schema, 'namespace', 'schema'), boost: -1 },
        children: Object.fromEntries(
          tables.map((table) => [
            key(table.name),
            {
              self: nameCompletion(table.name, 'type', table.kind.replace('_', ' ')),
              children: columnCompletions(table),
            },
          ]),
        ),
      },
    ]),
  );
}

/** Words after which a table is named. */
const beforeTable = ['from', 'join', 'into', 'update', 'table'] as const;

function namesTableNext(token: Token | undefined): boolean {
  return beforeTable.some((expected) => isWord(token, expected));
}

function changesTable(token: Token | undefined): boolean {
  return ['alter', 'drop', 'truncate', 'lock'].some((expected) => isWord(token, expected));
}

function isSymbol(token: Token | undefined, text: string): boolean {
  return token?.kind === 'symbol' && token.text === text;
}

/** The tables of the catalog that a statement names after FROM, JOIN, INTO or UPDATE. */
export function tablesNamed(
  statement: readonly Token[],
  catalog: Catalog,
  defaultSchema: string,
): Table[] {
  const found = new Set<Table>();
  statement.forEach((token, start) => {
    if (!namesTableNext(token)) {
      return;
    }
    let index = start + 1;
    for (;;) {
      if (isWord(statement[index], 'only')) {
        index += 1;
      }
      const first = nameOf(statement[index]);
      const qualified = isSymbol(statement[index + 1], '.');
      const name = qualified ? nameOf(statement[index + 2]) : first;
      const schema = qualified ? first : defaultSchema;
      const table =
        schema !== null && Object.hasOwn(catalog, schema)
          ? catalog[schema]?.find((candidate) => candidate.name === name)
          : undefined;
      if (table !== undefined) {
        found.add(table);
      }
      // Past the name and its alias, a comma brings another table.
      index += qualified ? 3 : 1;
      if (isWord(statement[index], 'as')) {
        index += 1;
      }
      if (!isSymbol(statement[index], ',') && nameOf(statement[index]) !== null) {
        index += 1;
      }
      if (!isSymbol(statement[index], ',')) {
        return;
      }
      index += 1;
    }
  });
  return [...found];
}

/** The columns of tables, once per name, with the tables that have it. */
function columnsOf(tables: readonly Table[]): Completion[] {
  const owners = new Map<string, string[]>();
  for (const table of tables) {
    for (const column of table.columns) {
      owners.set(column.name, [...(owners.get(column.name) ?? []), table.name]);
    }
  }
  return [...owners].map(([name, names]) => ({
    ...nameCompletion(name, 'property', names.join(', ')),
    boost: 2,
  }));
}

/** Completes a script against catalog; the tables of defaultSchema need no schema name. */
export function sqlCompletion(catalog: Catalog, defaultSchema: string): CompletionSource {
  const names = schemaCompletionSource({
    dialect: PostgreSQL,
    schema: completionSchema(catalog),
    defaultSchema,
  });
  const keywords = keywordCompletionSource(PostgreSQL);

  return async (context) => {
    const place = syntaxTree(context.state).resolveInner(context.pos, -1).name;
    if (['String', 'LineComment', 'BlockComment'].includes(place)) {
      return null;
    }
    const script = context.state.doc.toString();
    const typed = context.matchBefore(/[\p{L}\p{N}_$]+$/u);
    const from = typed?.from ?? context.pos;
    const tokens = tokenize(script);
    const before = tokens.filter((token) => token.to <= from);
    const previous = before.at(-1);

    if (place === 'QuotedIdentifier' || isSymbol(previous, '.')) {
      return names(context);
    }
    if (isWord(previous, 'table') && !changesTable(before.at(-2))) {
      // CREATE TABLE takes a new name: an existing one must not replace it.
      return null;
    }
    if (namesTableNext(previous)) {
      // Right after FROM, the tables show without a first letter to filter them.
      return names(new CompletionContext(context.state, context.pos, true));
    }
    if (typed === null && !context.explicit) {
      return null;
    }
    const statement = splitStatements(tokens).find(
      (candidate) => (candidate.at(-1)?.to ?? 0) >= from,
    );
    const found: (CompletionResult | null)[] = [
      { from, options: columnsOf(tablesNamed(statement ?? [], catalog, defaultSchema)) },
      await names(context),
      await keywords(context),
    ];
    const options = found.flatMap((result) => result?.options ?? []);
    return options.length === 0 ? null : { from, options, validFor: /^[\p{L}\p{N}_$]*$/u };
  };
}
