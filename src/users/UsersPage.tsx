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
    <section aria-label="Utilisateurs">
      <header className="table-header">
        <h2>Utilisateurs</h2>
        <label>
          Rechercher par email{' '}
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
          Nouvel utilisateur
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
        <p>Chargement des utilisateurs…</p>
      ) : (
        <>
          <p>
            {found.total} utilisateur{found.total > 1 ? 's' : ''}
          </p>
          <div className="grid">
            <table>
              <thead>
                <tr>
                  <th scope="col">Email</th>
                  <th scope="col">Identifiant</th>
                  <th scope="col">Créé le</th>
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
                    <td>{new Date(user.created_at).toLocaleString('fr-FR')}</td>
                    <td className="actions">
                      {pendingDelete === user.id ? (
                        <>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void confirmDelete(user)}
                          >
                            Confirmer la suppression
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDelete(null);
                            }}
                          >
                            Garder
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingDelete(user.id);
                          }}
                        >
                          Supprimer
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="pages" aria-label="Pages d'utilisateurs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => {
                setPage(page - 1);
              }}
            >
              Précédente
            </button>
            <span>
              Page {page} sur {pageCount}
            </span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => {
                setPage(page + 1);
              }}
            >
              Suivante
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
    <form
      className="row-form"
      aria-label="Nouvel utilisateur"
      onSubmit={(event) => void submit(event)}
    >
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
        Mot de passe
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
      <p>L&apos;utilisateur se connecte ensuite avec ce mot de passe ; il ne reçoit aucun email.</p>
      {error !== null && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" disabled={saving}>
          Créer
        </button>
        <button type="button" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}
