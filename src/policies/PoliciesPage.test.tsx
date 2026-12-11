import { fireEvent, render, screen, within } from '@testing-library/react';

import type { Policy, Table } from '../api/schemas';
import { testClient } from '../test-support/client';
import { fakeFetch, type FakeResponse } from '../test-support/fakeFetch';
import { column, todosTable } from '../test-support/tables';
import { PoliciesPage } from './PoliciesPage';

const notesTable: Table = {
  ...todosTable,
  name: 'notes',
  row_level_security: false,
  columns: [column('id', 'bigint'), column('owner', 'uuid')],
};

const readOwn: Policy = {
  table: 'todos',
  name: 'read own todos',
  command: 'SELECT',
  permissive: true,
  roles: ['authenticated'],
  using: '(owner = baseveo.user_id())',
  with_check: null,
};

const ran: FakeResponse = {
  body: { results: [{ command: 'CREATE POLICY', columns: [], rows: [], truncated: false }] },
};

async function showPolicies(routes: Parameters<typeof fakeFetch>[0] = {}) {
  const fake = fakeFetch({
    'GET /meta/v1/schemas/public/tables': { body: { tables: [notesTable, todosTable] } },
    'GET /meta/v1/schemas/public/policies': { body: { policies: [readOwn] } },
    'POST /meta/v1/query': ran,
    ...routes,
  });
  render(<PoliciesPage client={testClient(fake.fetch)} schema="public" />);
  await screen.findByRole('heading', { name: 'Policies' });
  return fake;
}

function tableCard(name: string) {
  return within(screen.getByRole('article', { name: `Table ${name}` }));
}

function sentQueries(fake: ReturnType<typeof fakeFetch>): unknown[] {
  return fake.calls
    .filter((call) => call.method === 'POST')
    .map((call) => (call.body as { query: unknown }).query);
}

describe('PoliciesPage', () => {
  it('shows each table with its row level security and policies', async () => {
    await showPolicies();

    expect(tableCard('todos').getByText('RLS on')).toBeDefined();
    expect(tableCard('todos').getByText('read own todos')).toBeDefined();
    expect(tableCard('notes').getByText('RLS off')).toBeDefined();
  });

  it('warns that the policies of a table without row level security are ignored', async () => {
    await showPolicies();

    expect(tableCard('notes').getByText(/Row level security is off/)).toBeDefined();
  });

  it('turns row level security on in one click', async () => {
    const fake = await showPolicies();

    fireEvent.click(tableCard('notes').getByRole('button', { name: 'Enable RLS' }));

    await screen.findAllByText('RLS on');
    expect(sentQueries(fake)).toEqual(['alter table "public"."notes" enable row level security;']);
  });

  it('turns row level security off only after confirmation', async () => {
    const fake = await showPolicies();

    fireEvent.click(tableCard('todos').getByRole('button', { name: 'Disable RLS' }));
    expect(sentQueries(fake)).toEqual([]);
    fireEvent.click(tableCard('todos').getByRole('button', { name: /^Confirm/ }));

    await tableCard('todos').findByRole('button', { name: 'Disable RLS' });
    expect(sentQueries(fake)).toEqual(['alter table "public"."todos" disable row level security;']);
  });

  it('deletes a policy only after confirmation', async () => {
    const fake = await showPolicies();

    fireEvent.click(tableCard('todos').getByRole('button', { name: 'Delete' }));
    expect(sentQueries(fake)).toEqual([]);
    fireEvent.click(tableCard('todos').getByRole('button', { name: 'Confirm deletion' }));

    await tableCard('todos').findByRole('button', { name: 'Delete' });
    expect(sentQueries(fake)).toEqual(['drop policy "read own todos" on "public"."todos";']);
  });

  it('creates a policy from a template and shows its SQL before saving', async () => {
    const fake = await showPolicies();

    fireEvent.click(tableCard('notes').getByRole('button', { name: 'New policy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Users read their own rows' }));
    const form = within(screen.getByRole('form', { name: 'New policy on notes' }));
    expect(form.getByText(/using \("owner" = baseveo.user_id\(\)\);/)).toBeDefined();
    fireEvent.click(form.getByRole('button', { name: 'Save policy' }));

    await tableCard('notes').findByRole('button', { name: 'New policy' });
    expect(screen.queryByRole('form')).toBeNull();
    expect(sentQueries(fake)[0]).toContain('create policy "users read their own notes"');
  });

  it('replaces an edited policy in one script', async () => {
    const fake = await showPolicies();

    fireEvent.click(tableCard('todos').getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Command'), { target: { value: 'ALL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save policy' }));

    await tableCard('todos').findByRole('button', { name: 'Edit' });
    const [script] = sentQueries(fake);
    expect(script).toMatch(/^drop policy "read own todos" on "public"."todos";\ncreate policy/);
    expect(script).toContain('  for all\n');
  });

  it('keeps the form open with the database error when saving fails', async () => {
    await showPolicies({
      'POST /meta/v1/query': {
        status: 400,
        body: { error: 'query_failed', message: 'column "owner" does not exist' },
      },
    });

    fireEvent.click(tableCard('todos').getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save policy' }));

    expect(await screen.findByText('column "owner" does not exist')).toBeDefined();
    expect(screen.getByRole('form', { name: 'Edit policy read own todos' })).toBeDefined();
  });
});
