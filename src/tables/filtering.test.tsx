import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { fakeFetch, type FakeResponse } from '../test-support/fakeFetch';
import { OpenTable } from '../test-support/OpenTable';
import { todosTable } from '../test-support/tables';

const milk = { id: 1, title: 'milk', done: null };
const eggs = { id: 2, title: 'eggs', done: true };

function open(answers: FakeResponse | FakeResponse[], table = todosTable) {
  const fake = fakeFetch({ 'GET /rest/v1/todos': answers });
  render(<OpenTable client={testClient(fake.fetch)} table={table} />);
  return fake;
}

function addFilter(column: string, operator: string, value: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
  const line = within(screen.getAllByRole('group').at(-1) as HTMLElement);
  fireEvent.change(line.getByLabelText('Column'), { target: { value: column } });
  fireEvent.change(line.getByLabelText('Operator'), { target: { value: operator } });
  fireEvent.change(line.getByLabelText('Value'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
}

/** A promise and what settles it. */
function later() {
  let settle: () => void = () => undefined;
  const settled = new Promise<void>((resolve) => {
    settle = resolve;
  });
  return { settled, settle };
}

describe('filtering, sorting and paging', () => {
  it('applies every filter, then removes one or all', async () => {
    const fake = open({ body: [milk] });
    await screen.findByText('milk');

    addFilter('title', 'ilike', 'mi*');
    addFilter('done', 'is', 'null');
    await waitFor(() => {
      expect(fake.calls).toHaveLength(3);
    });
    expect(fake.calls[2]?.url.searchParams.get('title')).toBe('ilike.mi*');
    expect(fake.calls[2]?.url.searchParams.get('done')).toBe('is.null');

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter 1' }));
    expect(fake.calls[3]?.url.searchParams.has('title')).toBe(false);
    expect(fake.calls[3]?.url.searchParams.get('done')).toBe('is.null');

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(fake.calls[4]?.url.searchParams.has('done')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    await screen.findByText('milk');
  });

  it('shows why a filter is refused and keeps the rows', async () => {
    open([
      { body: [milk] },
      { status: 400, body: { error: 'invalid_input', message: 'invalid input for type bigint' } },
    ]);
    await screen.findByText('milk');

    addFilter('id', 'eq', 'abc');

    const filters = within(screen.getByRole('form', { name: 'Filters' }));
    expect((await filters.findByRole('alert')).textContent).toBe('invalid input for type bigint');
    expect(screen.getByText('milk')).toBeTruthy();
  });

  it('sorts by the headers, with the primary key last', async () => {
    const fake = open({ body: [milk] }, { ...todosTable, kind: 'view' });
    await screen.findByText('milk');
    const order = () => fake.calls.at(-1)?.url.searchParams.get('order');

    fireEvent.click(screen.getByRole('button', { name: /^done/ }));
    expect(order()).toBe('done.asc,id.asc');
    fireEvent.click(screen.getByRole('button', { name: /^done/ }));
    fireEvent.click(screen.getByRole('button', { name: /^title/ }), { shiftKey: true });
    expect(order()).toBe('done.desc,title.asc,id.asc');
    expect(screen.getByRole('columnheader', { name: /^done/ }).getAttribute('aria-sort')).toBe(
      'descending',
    );
    await screen.findByText('milk');
  });

  it('pages through the rows and says where it is', async () => {
    const page = Array.from({ length: 25 }, (_, index) => ({ ...milk, id: index }));
    const fake = open({ body: page, headers: { 'Content-Range': '0-24/1340' } });

    fireEvent.change(await screen.findByLabelText('Rows per page'), { target: { value: '25' } });
    expect(await screen.findByText('Rows 1–25 of about 1,340')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('Rows 26–50 of about 1,340')).toBeTruthy();
    expect(fake.calls.at(-1)?.url.searchParams.get('offset')).toBe('25');
  });

  it('ignores the answers of requests that are no longer the current one', async () => {
    const first = later();
    const second = later();
    const third = later();
    open([
      { after: first.settled, body: [milk] },
      {
        after: second.settled,
        status: 400,
        body: { error: 'invalid_input', message: 'late refusal' },
      },
      { after: third.settled, body: [eggs] },
    ]);
    addFilter('id', 'eq', 'abc');
    addFilter('id', 'eq', '2');

    await act(async () => {
      third.settle();
      await third.settled;
    });
    expect(await screen.findByText('eggs')).toBeTruthy();
    await act(async () => {
      second.settle();
      first.settle();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(screen.getByText('eggs')).toBeTruthy();
    expect(screen.queryByText('milk')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
