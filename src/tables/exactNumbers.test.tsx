import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { Table } from '../api/schemas';
import { SqlEditor } from '../sql/SqlEditor';
import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { OpenTable } from '../test-support/OpenTable';
import { column } from '../test-support/tables';

// The rest service sends numeric and bigint values as strings holding every digit.
// 2^53 + 1 and 2^53 are the same JavaScript number, so a key that went through Number would
// edit or delete the neighbouring row.
const paymentsTable: Table = {
  name: 'payments',
  kind: 'table',
  row_level_security: false,
  estimated_rows: 2,
  primary_key: ['id'],
  columns: [
    column('id', 'bigint', { nullable: false }),
    column('amount', 'numeric'),
    column('quantity', 'integer'),
  ],
  foreign_keys: [],
  unique_constraints: [],
  constraints: [],
  realtime: false,
};

const rows = [
  { id: '9007199254740992', amount: '19.90', quantity: 3 },
  { id: '9007199254740993', amount: null, quantity: 4 },
];

async function showPayments(routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch({ 'GET /rest/v1/payments': { body: rows }, ...routes });
  render(<OpenTable client={testClient(fake.fetch)} table={paymentsTable} />);
  await screen.findByText('19.90');
  return fake;
}

/** The statements of the save, with their values. */
function savedStatements(fake: ReturnType<typeof fakeFetch>) {
  const call = fake.calls.find(({ method }) => method === 'POST');
  return (call?.body as { statements: unknown } | undefined)?.statements;
}

function rowAt(index: number) {
  return within(screen.getAllByRole('row')[index + 1] as HTMLElement);
}

describe('exact numbers in Studio', () => {
  it('shows numeric and bigint strings as the server sent them, and integers and null', async () => {
    await showPayments({});

    const cells = [0, 1].map((index) =>
      rowAt(index)
        .getAllByRole('cell')
        .slice(1, 4)
        .map((cell) => cell.textContent),
    );
    expect(cells).toEqual([
      ['9007199254740992', '19.90', '3'],
      ['9007199254740993', 'NULL', '4'],
    ]);
  });

  it('edits only the row of a key beyond 2^53, not its neighbour', async () => {
    const fake = await showPayments({ 'POST /meta/v1/query': { body: { results: [] } } });

    fireEvent.click(rowAt(1).getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByLabelText('NULL (amount)'));
    fireEvent.change(screen.getByLabelText(/^amount/), { target: { value: '20.10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep changes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(screen.queryByRole('group', { name: 'Unsaved changes' })).toBeNull();
    });
    expect(savedStatements(fake)).toEqual([
      {
        query: 'UPDATE "public"."payments" SET "amount" = $1 WHERE "id" = $2',
        params: ['20.10', '9007199254740993'],
      },
    ]);
  });

  it('deletes only the row of a key beyond 2^53', async () => {
    const fake = await showPayments({ 'POST /meta/v1/query': { body: { results: [] } } });

    fireEvent.click(rowAt(0).getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete 1 row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion of 1 row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(screen.queryByRole('group', { name: 'Unsaved changes' })).toBeNull();
    });
    expect(savedStatements(fake)).toEqual([
      { query: 'DELETE FROM "public"."payments" WHERE "id" = $1', params: ['9007199254740992'] },
    ]);
  });

  it('inserts the extremes and amounts as typed, for Postgres to convert', async () => {
    const fake = await showPayments({ 'POST /meta/v1/query': { body: { results: [] } } });

    fireEvent.click(screen.getByRole('button', { name: 'Add row' }));
    const form = within(screen.getByRole('form', { name: 'New row' }));
    fireEvent.change(form.getByLabelText(/^id/), {
      target: { value: '-9223372036854775808' },
    });
    fireEvent.change(form.getByLabelText(/^amount/), { target: { value: '19.90' } });
    fireEvent.change(form.getByLabelText(/^quantity/), { target: { value: '3' } });
    fireEvent.click(form.getByRole('button', { name: 'Add row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(screen.queryByRole('group', { name: 'Unsaved changes' })).toBeNull();
    });
    expect(savedStatements(fake)).toEqual([
      {
        query:
          'INSERT INTO "public"."payments" ("id", "amount", "quantity") VALUES ($1, $2, $3) RETURNING *',
        params: ['-9223372036854775808', '19.90', '3'],
      },
    ]);
  });

  it('shows SQL results with every digit', async () => {
    const fake = fakeFetch({
      'POST /meta/v1/query': {
        body: {
          results: [
            {
              command: 'SELECT 1',
              columns: [
                { name: 'smallest', type: 'int8' },
                { name: 'largest', type: 'int8' },
                { name: 'amount', type: 'numeric' },
              ],
              rows: [['-9223372036854775808', '9223372036854775807', '19.90']],
              truncated: false,
            },
          ],
        },
      },
    });
    render(
      <SqlEditor
        client={testClient(fake.fetch)}
        historyKey="history"
        storage={localStorage}
        now={() => new Date('2026-12-18T10:00:00Z')}
      />,
    );
    fireEvent.change(screen.getByLabelText('SQL script'), {
      target: { value: 'SELECT -9223372036854775808::int8, 9223372036854775807::int8, 19.90' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));

    await screen.findByText('SELECT 1');
    expect(screen.getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      '-9223372036854775808',
      '9223372036854775807',
      '19.90',
    ]);
  });
});
