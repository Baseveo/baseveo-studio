import { fireEvent, render, screen } from '@testing-library/react';

import { App } from './App';
import { fakeFetch } from './test-support/fakeFetch';
import { todosTable } from './test-support/tables';

function fillConnectionForm(key: string) {
  fireEvent.change(screen.getByLabelText('Clé service_role'), { target: { value: key } });
  fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
}

describe('App', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('opens the table editor once the key is accepted, and keeps the connection for the tab', async () => {
    const fake = fakeFetch({
      'GET /meta/v1/schemas/public/tables': { body: { tables: [todosTable] } },
      'GET /rest/v1/todos': { body: [] },
    });
    render(<App storage={sessionStorage} fetchFunction={fake.fetch} />);

    fillConnectionForm('service-key');

    expect(await screen.findByRole('navigation', { name: 'Tables' })).toBeTruthy();
    expect(sessionStorage.getItem('baseveo-studio.connection')).toContain('service-key');
  });

  it('stays on the connection form and saves nothing when the key is refused', async () => {
    const fake = fakeFetch({
      'GET /meta/v1/schemas/public/tables': {
        status: 403,
        body: { error: 'forbidden', message: 'this service needs the service_role key' },
      },
    });
    render(<App storage={sessionStorage} fetchFunction={fake.fetch} />);

    fillConnectionForm('anon-key');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'this service needs the service_role key',
    );
    expect(sessionStorage.getItem('baseveo-studio.connection')).toBeNull();
  });

  it('forgets the key on sign out', async () => {
    const fake = fakeFetch({
      'GET /meta/v1/schemas/public/tables': { body: { tables: [] } },
    });
    render(<App storage={sessionStorage} fetchFunction={fake.fetch} />);
    fillConnectionForm('service-key');

    fireEvent.click(await screen.findByRole('button', { name: 'Se déconnecter' }));

    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeTruthy();
    expect(sessionStorage.getItem('baseveo-studio.connection')).toBeNull();
  });
});
