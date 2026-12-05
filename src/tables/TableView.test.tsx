import { fireEvent, render, screen, within } from '@testing-library/react';

import { createApiClient } from '../api/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { todosTable } from '../test-support/tables';
import { TableView } from './TableView';

const connection = { url: 'http://127.0.0.1:54400', serviceKey: 'service-key', schema: 'public' };

const rows = [
  { id: 1, title: 'milk', done: null },
  { id: 2, title: 'eggs', done: true },
];

async function showTodos(routes: Parameters<typeof fakeFetch>[0], table = todosTable) {
  const fake = fakeFetch({ 'GET /rest/v1/todos': { body: rows }, ...routes });
  render(<TableView client={createApiClient(connection, fake.fetch)} table={table} />);
  await screen.findByText('milk');
  return fake;
}

describe('TableView', () => {
  it('shows each row, with NULL for missing values', async () => {
    await showTodos({});

    const cells = within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('cell');
    expect(cells.slice(0, 3).map((cell) => cell.textContent)).toEqual(['1', 'milk', 'NULL']);
  });

  it('updates only the changed column of the edited row', async () => {
    const fake = await showTodos({ 'PATCH /rest/v1/todos': { body: [] } });

    fireEvent.click(
      within(screen.getAllByRole('row')[1] as HTMLElement).getByRole('button', {
        name: 'Modifier',
      }),
    );
    fireEvent.change(screen.getByLabelText(/^title/), { target: { value: 'oat milk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await screen.findByRole('button', { name: 'Ajouter une ligne' });
    const patch = fake.calls.find((call) => call.method === 'PATCH');
    expect(patch?.url.searchParams.get('id')).toBe('eq.1');
    expect(patch?.body).toEqual({ title: 'oat milk' });
  });

  it('deletes a row only after confirmation', async () => {
    const fake = await showTodos({ 'DELETE /rest/v1/todos': { body: [] } });
    const firstRow = within(screen.getAllByRole('row')[1] as HTMLElement);

    fireEvent.click(firstRow.getByRole('button', { name: 'Supprimer' }));
    expect(fake.calls.some((call) => call.method === 'DELETE')).toBe(false);
    fireEvent.click(firstRow.getByRole('button', { name: 'Confirmer la suppression' }));

    await screen.findAllByRole('button', { name: 'Supprimer' });
    expect(fake.calls.find((call) => call.method === 'DELETE')?.url.searchParams.get('id')).toBe(
      'eq.1',
    );
  });

  it('shows the database refusal when an insert fails', async () => {
    await showTodos({
      'POST /rest/v1/todos': {
        status: 400,
        body: { error: 'invalid_input', message: 'null value in column "title"' },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une ligne' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));

    expect((await screen.findByRole('alert')).textContent).toBe('null value in column "title"');
  });

  it('keeps views read-only', async () => {
    await showTodos({}, { ...todosTable, kind: 'view', primary_key: [] });

    expect(screen.queryByRole('button', { name: 'Ajouter une ligne' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Modifier' })).toBeNull();
  });
});
