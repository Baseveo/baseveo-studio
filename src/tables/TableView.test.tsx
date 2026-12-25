import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { fakeFetch, type FakeResponse } from '../test-support/fakeFetch';
import { OpenTable } from '../test-support/OpenTable';
import { column, todosTable } from '../test-support/tables';

const rows = [
  { id: 1, title: 'milk', done: null },
  { id: 2, title: 'eggs', done: true },
  { id: 3, title: 'bread', done: false },
];

const saved: FakeResponse = { body: { results: [] } };

async function showTodos(save: FakeResponse | FakeResponse[] = saved, table = todosTable) {
  const fake = fakeFetch({ 'GET /rest/v1/todos': { body: rows }, 'POST /meta/v1/query': save });
  const onUnsaved = vi.fn();
  render(<OpenTable client={testClient(fake.fetch)} table={table} onUnsaved={onUnsaved} />);
  await screen.findByText('milk');
  return { ...fake, onUnsaved };
}

function rowOf(text: string) {
  return within(screen.getByText(text).closest('tr') as HTMLElement);
}

function editCell(text: string, value: string, name = 'title') {
  fireEvent.doubleClick(screen.getByText(text));
  const input = screen.getByLabelText(`Value of ${name}`);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

function save() {
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
}

const saves = (fake: Pick<ReturnType<typeof fakeFetch>, 'calls'>) =>
  fake.calls.filter(({ method }) => method === 'POST');

describe('TableView', () => {
  it('shows each row, with NULL for missing values', async () => {
    await showTodos();

    const cells = rowOf('milk').getAllByRole('cell');
    expect(cells.slice(1, 4).map((cell) => cell.textContent)).toEqual(['1', 'milk', 'NULL']);
  });

  it('saves three edits on two rows and a deletion in one request', async () => {
    const fake = await showTodos();

    editCell('milk', 'oat milk');
    fireEvent.doubleClick(rowOf('oat milk').getByText('NULL'));
    fireEvent.change(screen.getByLabelText('Value of done'), { target: { value: 'true' } });
    fireEvent.keyDown(screen.getByLabelText('Value of done'), { key: 'Enter' });
    editCell('eggs', "'); DROP TABLE x; --");
    fireEvent.click(rowOf('bread').getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete 1 row' }));
    expect(screen.getByText('3 changes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion of 1 row' }));

    expect(screen.getByText('4 changes')).toBeTruthy();
    expect(saves(fake)).toHaveLength(0);
    save();

    await waitFor(() => {
      expect(screen.queryByRole('group', { name: 'Unsaved changes' })).toBeNull();
    });
    expect(saves(fake).map((call) => call.body)).toEqual([
      {
        statements: [
          {
            query: 'UPDATE "public"."todos" SET "title" = $1, "done" = $2 WHERE "id" = $3',
            params: ['oat milk', 'true', '1'],
          },
          {
            query: 'UPDATE "public"."todos" SET "title" = $1 WHERE "id" = $2',
            params: ["'); DROP TABLE x; --", '2'],
          },
          { query: 'DELETE FROM "public"."todos" WHERE "id" = $1', params: ['3'] },
        ],
      },
    ]);
    // Reload is triggered by an effect after the change bar disappears.
    await waitFor(() => {
      expect(fake.calls.filter(({ method }) => method === 'GET')).toHaveLength(2);
    });
  });

  it('keeps the changes and shows the one the database refused', async () => {
    await showTodos({
      status: 400,
      body: { error: 'query_failed', message: 'value too long', statement: 1 },
    });
    editCell('milk', 'oat milk');
    editCell('eggs', 'x'.repeat(50));

    save();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Nothing was saved. Refused: the change of the row id = 2. value too long',
    );
    expect(screen.getByText('2 changes')).toBeTruthy();
    expect(screen.getByText('x'.repeat(50)).closest('tr')?.className).toBe('failed');
    expect(screen.getByText('oat milk').closest('tr')?.className).toBe('');
  });

  it('does not say that nothing was saved when the answer is lost', async () => {
    await showTodos({ status: 504, body: { error: 'gateway_timeout', message: 'Too slow.' } });
    editCell('milk', 'oat milk');

    save();

    expect((await screen.findByRole('alert')).textContent).toContain(
      'It is not known whether the changes were saved',
    );
  });

  it('says when a changed row was gone', async () => {
    await showTodos({
      body: { results: [{ command: 'UPDATE 0', columns: [], rows: [], truncated: false }] },
    });
    editCell('milk', 'oat milk');

    save();

    expect((await screen.findByRole('status')).textContent).toContain(
      'the change of the row id = 1',
    );
  });

  it('forgets an edit with Escape, one that changes nothing, and one that is undone', async () => {
    const { onUnsaved } = await showTodos();

    fireEvent.doubleClick(screen.getByText('milk'));
    const input = screen.getByLabelText('Value of title');
    fireEvent.change(input, { target: { value: 'oat milk' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByText('oat milk')).toBeNull();
    editCell('milk', 'milk');
    expect(onUnsaved).not.toHaveBeenCalled();

    editCell('milk', 'oat milk');
    expect(onUnsaved).toHaveBeenLastCalledWith(true);
    fireEvent.click(rowOf('oat milk').getByRole('button', { name: 'Undo' }));

    expect(screen.getByText('milk')).toBeTruthy();
    expect(onUnsaved).toHaveBeenLastCalledWith(false);
  });

  it('adds a row from the panel, which can be edited again before it is saved', async () => {
    const fake = await showTodos();

    fireEvent.click(screen.getByRole('button', { name: 'Add row' }));
    let panel = within(screen.getByRole('dialog'));
    fireEvent.change(panel.getByLabelText(/^title/), { target: { value: 'two\nlines' } });
    fireEvent.click(panel.getByRole('button', { name: 'Add row' }));
    fireEvent.click(rowOf('New').getByRole('button', { name: 'Edit' }));
    panel = within(screen.getByRole('dialog'));
    fireEvent.click(panel.getByLabelText('NULL (done)'));
    fireEvent.click(panel.getByRole('button', { name: 'Add row' }));
    expect(screen.getByText('1 change')).toBeTruthy();
    save();

    await waitFor(() => {
      expect(screen.queryByText('New')).toBeNull();
    });
    expect(saves(fake)[0]?.body).toEqual({
      statements: [
        {
          query: 'INSERT INTO "public"."todos" ("title", "done") VALUES ($1, $2) RETURNING *',
          params: ['two\nlines', null],
        },
      ],
    });
  });

  it('refuses a document that is not JSON before it is sent', async () => {
    const fake = fakeFetch({ 'GET /rest/v1/todos': { body: [{ id: 1, meta: '{"a": 1}' }] } });
    const table = { ...todosTable, columns: [column('id', 'bigint'), column('meta', 'jsonb')] };
    render(<OpenTable client={testClient(fake.fetch)} table={table} />);
    await screen.findByText('{"a": 1}');

    editCell('{"a": 1}', '{', 'meta');

    expect(screen.getByRole('alert').textContent).toBe('Invalid JSON in column meta.');
    expect(screen.queryByRole('group', { name: 'Unsaved changes' })).toBeNull();
  });

  it('forgets the selection when other rows are read', async () => {
    await showTodos();

    fireEvent.click(rowOf('milk').getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /^title/ }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Delete 1 row' })).toBeNull();
    });
  });

  it('never edits a generated or identity column in the grid', async () => {
    await showTodos();

    fireEvent.doubleClick(screen.getByText('1'));

    expect(screen.queryByLabelText('Value of id')).toBeNull();
  });

  it.each([
    ['a view', { ...todosTable, kind: 'view' as const }],
    ['a table without a primary key', { ...todosTable, primary_key: [] }],
  ])('keeps %s read-only', async (_name, table) => {
    await showTodos(saved, table);

    fireEvent.doubleClick(screen.getByText('milk'));

    expect(screen.queryByLabelText('Value of title')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });
});
