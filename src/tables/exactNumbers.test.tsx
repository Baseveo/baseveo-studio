import { fireEvent, render, screen, within } from '@testing-library/react';

import type { Table } from '../api/schemas';
import { SqlEditor } from '../sql/SqlEditor';
import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { column } from '../test-support/tables';
import { TableView } from './TableView';

// The rest service sends numeric and bigint values as strings holding every digit
// (Baseveo/baseveo-docs#91). 2^53 + 1 and 2^53 are the same JavaScript number, so a key that
// went through Number would edit or delete the neighbouring row.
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
};

const rows = [
  { id: '9007199254740992', amount: '19.90', quantity: 3 },
  { id: '9007199254740993', amount: null, quantity: 4 },
];

async function showPayments(routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch({ 'GET /rest/v1/payments': { body: rows }, ...routes });
  render(<TableView client={testClient(fake.fetch)} table={paymentsTable} />);
  await screen.findByText('19.90');
  return fake;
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
        .slice(0, 3)
        .map((cell) => cell.textContent),
    );
    expect(cells).toEqual([
      ['9007199254740992', '19.90', '3'],
      ['9007199254740993', 'NULL', '4'],
    ]);
  });

  it('edits only the row of a key beyond 2^53, not its neighbour', async () => {
    const fake = await showPayments({ 'PATCH /rest/v1/payments': { body: [] } });

    fireEvent.click(rowAt(1).getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByLabelText('NULL (amount)'));
    fireEvent.change(screen.getByLabelText(/^amount/), { target: { value: '20.10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('button', { name: 'Add row' });
    const patch = fake.calls.find((call) => call.method === 'PATCH');
    expect(patch?.url.searchParams.get('id')).toBe('eq.9007199254740993');
    expect(patch?.body).toEqual({ amount: '20.10' });
  });

  it('deletes only the row of a key beyond 2^53', async () => {
    const fake = await showPayments({ 'DELETE /rest/v1/payments': { body: [] } });

    fireEvent.click(rowAt(0).getByRole('button', { name: 'Delete' }));
    fireEvent.click(rowAt(0).getByRole('button', { name: 'Confirm deletion' }));

    await screen.findAllByRole('button', { name: 'Delete' });
    expect(fake.calls.find((call) => call.method === 'DELETE')?.url.searchParams.get('id')).toBe(
      'eq.9007199254740992',
    );
  });

  it('inserts the extremes and amounts as typed, for Postgres to convert', async () => {
    const fake = await showPayments({ 'POST /rest/v1/payments': { body: [] } });

    fireEvent.click(screen.getByRole('button', { name: 'Add row' }));
    fireEvent.change(screen.getByLabelText(/^id/), {
      target: { value: '-9223372036854775808' },
    });
    fireEvent.change(screen.getByLabelText(/^amount/), { target: { value: '19.90' } });
    fireEvent.change(screen.getByLabelText(/^quantity/), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await screen.findByRole('button', { name: 'Add row' });
    expect(fake.calls.find((call) => call.method === 'POST')?.body).toEqual({
      id: '-9223372036854775808',
      amount: '19.90',
      quantity: '3',
    });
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
