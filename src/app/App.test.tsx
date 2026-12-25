import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { fakeFetch } from '../test-support/fakeFetch';
import { todosTable } from '../test-support/tables';
import { App } from './App';

const origin = 'http://127.0.0.1:54402';

function showApp(routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch({ 'GET /api/config': { body: { schema: 'public' } }, ...routes });
  render(<App origin={origin} fetchFunction={fake.fetch} />);
  return fake;
}

describe('App', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('opens the table editor without asking for a key, through its own server', async () => {
    const fake = showApp({
      'GET /api/meta/v1/schemas/public/tables': { body: { tables: [todosTable] } },
      'GET /api/rest/v1/todos': { body: [] },
    });

    expect(await screen.findByRole('navigation', { name: 'Tables' })).toBeTruthy();
    expect(screen.queryByLabelText(/key/)).toBeNull();
    expect(fake.calls.every((call) => call.url.origin === origin)).toBe(true);
    expect(fake.calls.every((call) => !('apikey' in call.headers))).toBe(true);
  });

  it('edits the schema the server names', async () => {
    showApp({
      'GET /api/config': { body: { schema: 'shop' } },
      'GET /api/meta/v1/schemas/shop/tables': { body: { tables: [] } },
    });

    expect(await screen.findByText('shop')).toBeTruthy();
  });

  it('says so when its server cannot give its settings', async () => {
    showApp({ 'GET /api/config': { status: 502, body: { error: 'x', message: 'x' } } });

    expect((await screen.findByRole('alert')).textContent).toContain('HTTP 502');
  });

  it('opens the table named in the address', async () => {
    const notes = { ...todosTable, name: 'notes' };
    window.history.replaceState(null, '', '/tables/public/notes');
    showApp({
      'GET /api/meta/v1/schemas/public/tables': { body: { tables: [todosTable, notes] } },
      'GET /api/rest/v1/notes': { body: [] },
    });

    const tables = await screen.findByRole('navigation', { name: 'Tables' });
    expect(within(tables).getByRole('button', { current: true }).textContent).toBe('notes');
  });

  it('keeps the filters and sort of a table in the address, and forgets them on another', async () => {
    const notes = { ...todosTable, name: 'notes' };
    window.history.replaceState(null, '', '/tables/public/todos?filter=title:ilike:mi*');
    const fake = showApp({
      'GET /api/meta/v1/schemas/public/tables': { body: { tables: [todosTable, notes] } },
      'GET /api/rest/v1/todos': { body: [] },
      'GET /api/rest/v1/notes': { body: [] },
    });

    fireEvent.click(await screen.findByRole('button', { name: /^title/ }));

    expect(window.location.search).toBe('?filter=title:ilike:mi*&order=title.asc');
    await waitFor(() => {
      expect(fake.calls.at(-1)?.url.searchParams.get('order')).toBe('title.asc,id.asc');
    });
    expect(fake.calls.at(-1)?.url.searchParams.get('title')).toBe('ilike.mi*');

    fireEvent.click(screen.getByRole('button', { name: 'notes' }));

    expect(window.location.pathname + window.location.search).toBe('/tables/public/notes');
  });

  describe('with edits that are not saved', () => {
    async function editTodos() {
      window.history.replaceState(null, '', '/tables/public/todos');
      const fake = showApp({
        'GET /api/meta/v1/schemas/public/tables': {
          body: { tables: [todosTable, { ...todosTable, name: 'notes' }] },
        },
        'GET /api/rest/v1/todos': { body: [{ id: 1, title: 'milk', done: null }] },
        'GET /api/rest/v1/notes': { body: [] },
      });
      fireEvent.doubleClick(await screen.findByText('milk'));
      const input = screen.getByLabelText('Value of title');
      fireEvent.change(input, { target: { value: 'oat milk' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      return fake;
    }

    it('asks before leaving the table, and stays', async () => {
      await editTodos();

      fireEvent.click(screen.getByRole('button', { name: 'notes' }));
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Stay' }));

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(window.location.pathname).toBe('/tables/public/todos');
      expect(screen.getByText('oat milk')).toBeTruthy();
    });

    it('asks too when the browser goes back to another screen, and leaves', async () => {
      await editTodos();

      act(() => {
        window.history.replaceState(null, '', '/users');
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(screen.getByText('oat milk')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));

      expect(screen.queryByText('oat milk')).toBeNull();
      expect(screen.getByRole('link', { name: 'Users' }).getAttribute('aria-current')).toBe('page');
    });

    it('drops them when the table that opens is the same one', async () => {
      await editTodos();

      fireEvent.click(screen.getByRole('link', { name: 'Table editor' }));
      fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));

      expect(await screen.findByText('milk')).toBeTruthy();
      expect(screen.queryByRole('group', { name: 'Unsaved changes' })).toBeNull();
    });

    it('keeps them while the rows are sorted', async () => {
      await editTodos();

      fireEvent.click(screen.getByRole('button', { name: /^title/ }));

      expect(screen.queryByRole('alertdialog')).toBeNull();
      await screen.findByText('Rows 1–1');
      expect(screen.getByText('oat milk')).toBeTruthy();
    });
  });

  it('gives each screen its address', async () => {
    showApp({ 'GET /api/meta/v1/schemas/public/tables': { body: { tables: [] } } });

    fireEvent.click(await screen.findByRole('link', { name: 'SQL editor' }));

    expect(window.location.pathname).toBe('/sql');
    expect(screen.getByRole('link', { name: 'SQL editor' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });
});
