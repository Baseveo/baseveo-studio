import { useCallback, useEffect, useState, type SubmitEvent } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { User, UsersPage as Page } from '../api/schemas';

/** Users per page of the list. */
export const usersPerPage = 50;

interface UsersPageProps {
  readonly client: ApiClient;
}

/** Accounts of the project: search, create and delete them through the auth admin API. */
export function UsersPage({ client }: UsersPageProps) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFound(await client.listUsers({ page, perPage: usersPerPage, email: search }));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [client, page, search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(email: string, password: string): Promise<string | null> {
    try {
      await client.createUser(email, password);
    } catch (caught) {
      return errorMessage(caught);
    }
    setCreating(false);
    await load();
    return null;
  }

  async function confirmDelete(user: User) {
    try {
      await client.deleteUser(user.id);
      setPendingDelete(null);
      await load();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const pageCount = found === null ? 1 : Math.max(1, Math.ceil(found.total / usersPerPage));

  return (
    <section aria-label="Users">
      <header className="table-header">
        <h2>Users</h2>
        <label>
          Search by email{' '}
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setCreating(true);
          }}
        >
          New user
        </button>
      </header>

      {creating && (
        <NewUserForm
          onCreate={create}
          onCancel={() => {
            setCreating(false);
          }}
        />
      )}

      {error !== null && <p role="alert">{error}</p>}

      {found === null ? (
        <p>Loading users…</p>
      ) : (
        <>
          <p>
            {found.total} user{found.total === 1 ? '' : 's'}
          </p>
          <div className="grid">
            <table>
              <thead>
                <tr>
                  <th scope="col">Email</th>
                  <th scope="col">ID</th>
                  <th scope="col">Created</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {found.users.map((user) => (
                  <tr key={user.id}>
                    <td>{user.email}</td>
                    <td>
                      <code>{user.id}</code>
                    </td>
                    <td>{new Date(user.created_at).toLocaleString('en-US')}</td>
                    <td className="actions">
                      {pendingDelete === user.id ? (
                        <>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void confirmDelete(user)}
                          >
                            Confirm deletion
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDelete(null);
                            }}
                          >
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingDelete(user.id);
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="pages" aria-label="User pages">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => {
                setPage(page - 1);
              }}
            >
              Previous
            </button>
            <span>
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => {
                setPage(page + 1);
              }}
            >
              Next
            </button>
          </nav>
        </>
      )}
    </section>
  );
}

interface NewUserFormProps {
  /** Resolves to an error message to show, or null once the user exists. */
  readonly onCreate: (email: string, password: string) => Promise<string | null>;
  readonly onCancel: () => void;
}

function NewUserForm({ onCreate, onCancel }: NewUserFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const failure = await onCreate(email, password);
    setSaving(false);
    setError(failure);
  }

  return (
    <form className="row-form" aria-label="New user" onSubmit={(event) => void submit(event)}>
      <label>
        Email
        <input
          type="email"
          required
          autoComplete="off"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
      </label>
      <label>
        Password
        <input
          type="password"
          required
          autoComplete="new-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
      </label>
      <p>The user then signs in with this password; they receive no email.</p>
      {error !== null && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" disabled={saving}>
          Create
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
