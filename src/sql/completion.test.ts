import { CompletionContext } from '@codemirror/autocomplete';
import { PostgreSQL, sql } from '@codemirror/lang-sql';
import { EditorState } from '@codemirror/state';

import { column, todosTable } from '../test-support/tables';
import { sqlCompletion, writtenName, type Catalog } from './completion';

const catalog: Catalog = {
  public: [
    todosTable,
    {
      ...todosTable,
      name: 'Order',
      columns: [column('id', 'uuid'), column('user', 'uuid'), column('Total', 'numeric')],
    },
  ],
  auth: [{ ...todosTable, name: 'users', columns: [column('email')] }],
};

/** What completes at the "|" of script. */
async function completions(script: string, explicit = false) {
  const pos = script.indexOf('|');
  const state = EditorState.create({
    doc: script.replace('|', ''),
    extensions: sql({ dialect: PostgreSQL }),
  });
  const result = await sqlCompletion(
    catalog,
    'public',
  )(new CompletionContext(state, pos, explicit));
  return (result?.options ?? []).map((option) =>
    typeof option.apply === 'string' ? option.apply : option.label,
  );
}

describe('sqlCompletion', () => {
  it('shows the tables of the exposed schema and the schemas after FROM', async () => {
    const offered = await completions('select * from |');
    expect(offered).toEqual(expect.arrayContaining(['todos', '"Order"', 'auth', 'public']));
    expect(offered).not.toContain('select');
  });

  it('shows the tables of a schema after its name', async () => {
    expect(await completions('select * from auth.|')).toEqual(['users']);
  });

  it.each(['select todos.| from todos', 'select t.| from todos t', 'select t.| from todos as t'])(
    'shows the columns of a table in %s',
    async (script) => {
      expect(await completions(script)).toEqual(['id', 'title', 'done']);
    },
  );

  it('shows the columns of the tables that the statement names, and keywords', async () => {
    const offered = await completions(
      'select email from auth.users; select t| from todos t, "Order" o; select 1',
    );
    expect(offered).toEqual(expect.arrayContaining(['title', '"Total"', '"user"', 'then']));
    expect(offered).not.toContain('email');
  });

  it.each(["select 'fr| '", '-- fr|', '/* fr| */', 'create table |', 'select |', 'select 1.|'])(
    'shows nothing in %s',
    async (script) => {
      expect(await completions(script)).toEqual([]);
    },
  );
});

describe('writtenName', () => {
  it('quotes only the names that Postgres would read otherwise', () => {
    expect(['todos', 'user', 'Order', 'a b', 'q"t'].map(writtenName)).toEqual([
      'todos',
      '"user"',
      '"Order"',
      '"a b"',
      '"q""t"',
    ]);
  });
});
