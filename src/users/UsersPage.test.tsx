import { fireEvent, render, screen, within } from '@testing-library/react';

import { createApiClient } from '../api/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { UsersPage } from './UsersPage';

const connection = { url: 'http://127.0.0.1:54400', serviceKey: 'service-key', schema: 'public' };

const alice = { id: 'user-1', email: 'alice@example.com', created_at: '2026-12-05T10:00:00Z' };
const bob = { id: 'user-2', email: 'bob@example.com', created_at: '2026-12-05T11:00:00Z' };

async function showUsers(routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch({
    'GET /auth/v1/admin/users': { body: { users: [alice, bob], total: 2 } },
    ...routes,
  });
  render(<UsersPage client={createApiClient(connection, fake.fetch)} />);
  await screen.findByText('alice@example.com');
  return fake;
}

describe('UsersPage', () => {
  it('lists the users with their total', async () => {
    await showUsers({});

    expect(screen.getByText('bob@example.com')).toBeDefined();
    expect(screen.getByText('2 utilisateurs')).toBeDefined();
  });

  it('searches by email from the first page', async () => {
    const fake = await showUsers({});

    fireEvent.change(screen.getByLabelText(/Rechercher par email/), {
      target: { value: 'ali' },
    });

    await screen.findByText('alice@example.com');
    const last = fake.calls.at(-1);
    expect(last?.url.searchParams.get('email')).toBe('ali');
    expect(last?.url.searchParams.get('page')).toBe('1');
  });

  it('creates a user with the typed email and password', async () => {
    const fake = await showUsers({ 'POST /auth/v1/admin/users': { status: 201, body: alice } });

    fireEvent.click(screen.getByRole('button', { name: 'Nouvel utilisateur' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'carol@example.com' } });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
      target: { value: 'correct horse battery staple' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Créer' }));

    await screen.findByRole('button', { name: 'Nouvel utilisateur' });
    expect(fake.calls.find((call) => call.method === 'POST')?.body).toEqual({
      email: 'carol@example.com',
      password: 'correct horse battery staple',
    });
  });

  it('shows why a user could not be created', async () => {
    await showUsers({
      'POST /auth/v1/admin/users': {
        status: 409,
        body: { error: 'email_taken', message: 'email already registered' },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Nouvel utilisateur' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'alice@example.com' } });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
      target: { value: 'correct horse battery staple' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Créer' }));

    expect((await screen.findByRole('alert')).textContent).toBe('email already registered');
  });

  it('deletes a user only after confirmation', async () => {
    const fake = await showUsers({ 'DELETE /auth/v1/admin/users/user-1': { status: 204 } });
    const firstRow = within(screen.getAllByRole('row')[1] as HTMLElement);

    fireEvent.click(firstRow.getByRole('button', { name: 'Supprimer' }));
    expect(fake.calls.some((call) => call.method === 'DELETE')).toBe(false);
    fireEvent.click(firstRow.getByRole('button', { name: 'Confirmer la suppression' }));

    await screen.findAllByRole('button', { name: 'Supprimer' });
    expect(fake.calls.find((call) => call.method === 'DELETE')?.url.pathname).toBe(
      '/auth/v1/admin/users/user-1',
    );
  });
});
