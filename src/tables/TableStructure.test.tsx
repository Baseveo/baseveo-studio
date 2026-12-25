import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { Table } from '../api/schemas';
import { testClient } from '../test-support/client';
import { fakeFetch, type FakeResponse } from '../test-support/fakeFetch';
import { column, todosTable } from '../test-support/tables';
import { TablesPage } from './TablesPage';

const done: FakeResponse = { body: { results: [] } };

/** Opens the page on tables; the catalog gives after once the SQL has run. */
async function openPage(tables: Table[], after: Table[] = tables, run: FakeResponse = done) {
  const fake = fakeFetch({
    'GET /meta/v1/schemas': { body: { schemas: ['auth', 'public'] } },
    'GET /meta/v1/schemas/public/tables': [{ body: { tables } }, { body: { tables: after } }],
    'GET /meta/v1/schemas/auth/tables': {
      body: { tables: [{ ...todosTable, name: 'users', columns: [column('id', 'uuid')] }] },
    },
    'GET /rest/v1/todos': { body: [] },
    'POST /meta/v1/query': run,
  });
  const onOpen = vi.fn();
  const onOpenPolicies = vi.fn();
  render(
    <TablesPage
      client={testClient(fake.fetch)}
      schema="public"
      selectedName={null}
      query=""
      onOpen={onOpen}
      policiesHref="/policies"
      onOpenPolicies={onOpenPolicies}
      onUnsaved={() => undefined}
    />,
  );
  await screen.findByRole('button', { name: 'New table' });
  return { ...fake, onOpen, onOpenPolicies };
}

const scripts = (fake: Pick<ReturnType<typeof fakeFetch>, 'calls'>) =>
  fake.calls
    .filter(({ method }) => method === 'POST')
    .map(({ body }) => (body as { query: string }).query);

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('creating a table', () => {
  it('shows the SQL, runs it, then opens the table', async () => {
    const { onOpen, onOpenPolicies, ...fake } = await openPage([], [todosTable]);

    click('New table');
    fill('Table name', 'todos');
    fireEvent.click(screen.getByRole('link', { name: 'Policies' }));
    expect(onOpenPolicies).toHaveBeenCalled();
    click('Review');

    const sql = screen.getByText(/create table/).textContent;
    expect(sql).toBe(
      [
        'create table "public"."todos" (',
        '  "id" bigint generated always as identity primary key,',
        '  "created_at" timestamptz default now()',
        ');',
        'alter table "public"."todos" enable row level security;',
      ].join('\n'),
    );
    expect(scripts(fake)).toEqual([]);
    click('Run');

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledWith('todos', '');
    });
    expect(scripts(fake)).toEqual([sql]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('marks the place of an error in the SQL', async () => {
    await openPage([], [], {
      status: 400,
      body: { error: 'query_failed', message: 'type "txt" does not exist', position: 104 },
    });
    click('New table');
    fill('Table name', 'todos');
    fireEvent.change(screen.getAllByLabelText('Type')[1] as HTMLElement, {
      target: { value: 'txt' },
    });
    click('Review');
    const sql = screen.getByText(/create table/).textContent;
    expect(sql.indexOf('txt')).toBe(103);
    click('Run');

    expect((await screen.findByRole('alert')).textContent).toBe('type "txt" does not exist');
    expect(document.querySelector('mark')?.textContent).toBe('txt');
  });
});

describe('changing a table', () => {
  async function openStructure(...others: [after?: Table, run?: FakeResponse]) {
    const page = await openPage([todosTable], [others[0] ?? todosTable], others[1]);
    click('Structure');
    return page;
  }

  it('adds a column, then shows the structure of the catalog', async () => {
    const fake = await openStructure({
      ...todosTable,
      columns: [...todosTable.columns, column('note', 'text')],
    });

    click('Add column');
    fill('Name', 'note');
    click('Review');
    click('Run');

    const columns = within(await screen.findByRole('table', { name: 'Columns' }));
    expect(columns.getByRole('cell', { name: 'note' })).toBeTruthy();
    expect(scripts(fake)).toEqual(['alter table "public"."todos" add column "note" text;']);
  });

  it('drops the table only once its name is typed', async () => {
    const fake = await openStructure();

    click('Drop table');
    const run = screen.getByRole<HTMLButtonElement>('button', { name: 'Run' });
    expect(run.disabled).toBe(true);
    fill('Type todos to confirm', 'todo');
    expect(run.disabled).toBe(true);
    fill('Type todos to confirm', 'todos');
    click('Run');

    await waitFor(() => {
      expect(fake.onOpen).toHaveBeenCalledWith(null, '');
    });
    expect(scripts(fake)).toEqual(['drop table "public"."todos";']);
  });

  it('asks for the name before a change of type or the loss of a column', async () => {
    await openStructure();

    click('Drop title');
    expect(screen.getByLabelText('Type todos to confirm')).toBeTruthy();
    click('Back');
    click('Change title');
    fill('Type', 'integer');
    fill('Conversion of the values (USING, optional)', 'length(title)');
    click('Review');

    expect(screen.getByLabelText('Type todos to confirm')).toBeTruthy();
    expect(screen.getByText(/type integer using length\(title\)/)).toBeTruthy();
  });

  it('renames the table and opens it under its new name', async () => {
    const { onOpen } = await openStructure({ ...todosTable, name: 'tasks' });

    click('Rename table');
    fill('Table name', 'tasks');
    click('Review');
    click('Run');

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledWith('tasks', '');
    });
  });

  it('proposes the key of the table that a foreign key names, in any schema', async () => {
    await openStructure();

    click('Add foreign key');
    await screen.findByRole('option', { name: 'auth' });
    fill('Referenced schema', 'auth');
    await screen.findByRole('option', { name: 'users' });
    fill('Referenced table', 'users');
    fill('Column', 'title');
    fill('On delete', 'cascade');
    click('Review');

    expect(screen.getByText(/foreign key/).textContent).toContain(
      'foreign key ("title")\n  references "auth"."users" ("id")\n  on delete cascade on update no action;',
    );
  });

  it('writes the primary key, unique, check, RLS and Realtime changes', async () => {
    await openStructure();
    const sql = () => document.querySelector('pre')?.textContent;

    click('Primary key');
    fireEvent.click(screen.getByLabelText('title'));
    click('Review');
    expect(sql()).toContain('drop constraint "todos_pkey",\n  add primary key ("id", "title");');
    click('Back');
    click('Back to the structure');

    click('Add unique');
    fireEvent.click(screen.getByLabelText('title'));
    click('Review');
    expect(sql()).toBe('alter table "public"."todos" add unique ("title");');
    click('Back');
    click('Back to the structure');

    click('Add check');
    fill('Condition (SQL)', "title <> ''");
    click('Review');
    expect(sql()).toBe(`alter table "public"."todos" add check (title <> '');`);
    click('Back');
    click('Back to the structure');

    click('Turn RLS off');
    expect(sql()).toBe('alter table "public"."todos" disable row level security;');
    click('Back');
    click('Turn Realtime on');
    expect(sql()).toBe('alter publication baseveo_realtime add table "public"."todos";');
  });

  it('is not offered on a view', async () => {
    await openPage([{ ...todosTable, kind: 'view' }]);

    expect(screen.queryByRole('button', { name: 'Structure' })).toBeNull();
  });

  it('does not claim that the SQL failed when its answer is lost', async () => {
    await openStructure(undefined, {
      status: 504,
      body: { error: 'gateway_timeout', message: 'Slow.' },
    });

    click('Turn RLS off');
    click('Run');

    expect((await screen.findByRole('alert')).textContent).toContain(
      'not known whether the SQL ran',
    );
  });
});
