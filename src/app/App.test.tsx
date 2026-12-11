import { fireEvent, render, screen, within } from '@testing-library/react';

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

  it('gives each screen its address', async () => {
    showApp({ 'GET /api/meta/v1/schemas/public/tables': { body: { tables: [] } } });

    fireEvent.click(await screen.findByRole('link', { name: 'SQL editor' }));

    expect(window.location.pathname).toBe('/sql');
    expect(screen.getByRole('link', { name: 'SQL editor' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });
});
