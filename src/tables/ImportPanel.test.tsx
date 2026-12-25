import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { fakeFetch, type FakeResponse } from '../test-support/fakeFetch';
import { OpenTable } from '../test-support/OpenTable';
import { todosTable } from '../test-support/tables';

async function openImport(answers: FakeResponse | FakeResponse[], csv: string) {
  const fake = fakeFetch({ 'GET /rest/v1/todos': { body: [] }, 'POST /meta/v1/query': answers });
  const onUnsaved = vi.fn();
  render(<OpenTable client={testClient(fake.fetch)} table={todosTable} onUnsaved={onUnsaved} />);
  fireEvent.click(screen.getByRole('button', { name: 'Import' }));
  fireEvent.change(screen.getByLabelText(/^CSV file/), {
    target: { files: [new File([csv], 'todos.csv')] },
  });
  await screen.findByLabelText('Separator');
  return { ...fake, onUnsaved, panel: within(screen.getByRole('dialog')) };
}

const statements = (fake: Pick<ReturnType<typeof fakeFetch>, 'calls'>) =>
  fake.calls.filter(({ method }) => method === 'POST').map(({ body }) => body);

describe('ImportPanel', () => {
  it('matches the columns by name, shows the rows, then imports them', async () => {
    const { panel, onUnsaved, ...fake } = await openImport(
      { body: { results: [] } },
      'TITLE;Extra;done\nmilk;1;\n"";2;true\n',
    );

    expect(panel.getByLabelText<HTMLSelectElement>('Separator').value).toBe(';');
    expect(panel.getByLabelText<HTMLSelectElement>('TITLE').value).toBe('title');
    expect(panel.getByLabelText<HTMLSelectElement>('Extra').value).toBe('');
    expect(panel.getByRole('cell', { name: 'milk' })).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Import 2 rows' }));
    expect(onUnsaved).toHaveBeenLastCalledWith(true);

    expect(await panel.findByText('2 rows imported.')).toBeTruthy();
    const query = 'INSERT INTO "public"."todos" ("title", "done") VALUES ($1, $2)';
    expect(statements(fake)).toEqual([
      {
        statements: [
          { query, params: ['milk', null] },
          { query, params: ['', 'true'] },
        ],
      },
    ]);
    expect(onUnsaved).toHaveBeenLastCalledWith(false);
    await waitFor(() => {
      expect(fake.calls.filter(({ method }) => method === 'GET')).toHaveLength(2);
    });
  });

  it('shows the line that is refused, with its values', async () => {
    const { panel } = await openImport(
      {
        status: 400,
        body: { error: 'query_failed', message: 'invalid input for boolean', statement: 1 },
      },
      'title,done\nmilk,true\neggs,perhaps\n',
    );

    fireEvent.click(panel.getByRole('button', { name: 'Import 2 rows' }));

    const alert = await panel.findByRole('alert');
    expect(alert.textContent).toContain('Line 3: invalid input for boolean');
    expect(alert.textContent).toContain('No row was imported.');
    expect(within(alert).getByText('perhaps')).toBeTruthy();
  });

  it('reads a file without a header, and lets the user choose the columns', async () => {
    const { panel, ...fake } = await openImport({ body: { results: [] } }, 'milk,true\n');

    fireEvent.click(panel.getByLabelText('The first line is a header'));
    fireEvent.change(panel.getByLabelText('Field 1'), { target: { value: 'title' } });
    expect(panel.getByRole('alert').textContent).toBe('Two fields go to the column title.');
    fireEvent.change(panel.getByLabelText('Field 2'), { target: { value: '' } });
    fireEvent.click(panel.getByRole('button', { name: 'Import 1 row' }));

    expect(await panel.findByText('1 row imported.')).toBeTruthy();
    expect(statements(fake)).toEqual([
      {
        statements: [
          { query: 'INSERT INTO "public"."todos" ("title") VALUES ($1)', params: ['milk'] },
        ],
      },
    ]);
  });

  it('is offered on a table without a primary key, not on a view', () => {
    const fake = fakeFetch({ 'GET /rest/v1/todos': { body: [] } });
    const table = { ...todosTable, primary_key: [] };
    const client = testClient(fake.fetch);
    const { unmount } = render(<OpenTable client={client} table={table} />);
    expect(screen.getByRole('button', { name: 'Import' })).toBeTruthy();
    unmount();

    render(<OpenTable client={client} table={{ ...table, kind: 'view' }} />);
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });

  it('refuses a file that is not CSV', async () => {
    const { panel } = await openImport({ body: { results: [] } }, 'title\n"milk');

    expect(panel.getByRole('alert').textContent).toBe('Line 2: A quoted field is never closed.');
    expect(panel.getByRole<HTMLButtonElement>('button', { name: /^Import/ }).disabled).toBe(true);
  });
});
