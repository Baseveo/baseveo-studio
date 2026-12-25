import { useCallback, useEffect, useState } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { Policy, Table } from '../api/schemas';
import { rowLevelSecuritySql } from '../database/tableSql';
import { PolicyEditor } from './PolicyEditor';
import { dropPolicySql } from './policySql';

interface PoliciesPageProps {
  readonly client: ApiClient;
  readonly schema: string;
}

/** What the page shows of the schema: its tables and their policies. */
interface Catalog {
  readonly tables: readonly Table[];
  readonly policies: readonly Policy[];
}

/** The policy being written: a new one on a table, or an existing one. */
type Editing =
  | { readonly table: string; readonly original: null }
  | { readonly table: string; readonly original: Policy };

/** Something that waits for a second click before it changes the database. */
type Pending =
  | { readonly kind: 'drop'; readonly policy: Policy }
  | { readonly kind: 'disable'; readonly table: string };

function commandLabel(policy: Policy): string {
  return policy.command === 'ALL' ? 'all commands' : policy.command;
}

/**
 * Row level security of the exposed schema: for each table, whether it is on and the policies
 * that let rows through. Every change runs as SQL that the page shows first.
 */
export function PoliciesPage({ client, schema }: PoliciesPageProps) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [working, setWorking] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([client.listTables(schema), client.listPolicies(schema)]).then(
        ([tables, policies]) => ({
          tables: tables.filter((table) => table.kind === 'table'),
          policies,
        }),
      ),
    [client, schema],
  );

  useEffect(() => {
    let current = true;
    load().then(
      (loaded) => {
        if (current) {
          setCatalog(loaded);
        }
      },
      (caught: unknown) => {
        if (current) {
          setLoadError(errorMessage(caught));
        }
      },
    );
    // A late answer for a schema or client the page no longer shows is dropped.
    return () => {
      current = false;
    };
  }, [load]);

  /** Runs sql, then reads the catalog again; resolves to an error message, or null. */
  async function apply(sql: string): Promise<string | null> {
    try {
      await client.runQuery(sql);
    } catch (caught) {
      return errorMessage(caught);
    }
    try {
      setCatalog(await load());
    } catch (caught) {
      return `Saved, but the policies could not be read again: ${errorMessage(caught)}`;
    }
    return null;
  }

  async function confirmPending(action: Pending) {
    setWorking(true);
    const sql =
      action.kind === 'drop'
        ? dropPolicySql(schema, action.policy)
        : rowLevelSecuritySql(schema, action.table, false);
    setActionError(await apply(sql));
    setPending(null);
    setWorking(false);
  }

  async function enable(table: string) {
    setWorking(true);
    setActionError(await apply(rowLevelSecuritySql(schema, table, true)));
    setWorking(false);
  }

  if (loadError !== null) {
    return <p role="alert">{loadError}</p>;
  }
  if (catalog === null) {
    return <p>Loading policies…</p>;
  }
  return (
    <section className="policies-page" aria-labelledby="policies-title">
      <header className="screen-header">
        <h2 id="policies-title">Policies</h2>
        <p>
          With row level security on, the anon and authenticated roles only see and change the rows
          a policy lets through; service_role and the table owner are not limited. In policies,{' '}
          <code>baseveo.user_id()</code> is the signed-in user.
        </p>
      </header>
      {actionError !== null && <p role="alert">{actionError}</p>}
      {catalog.tables.length === 0 && <p>There is no table in {schema}.</p>}
      {catalog.tables.map((table) => {
        const policies = catalog.policies.filter((policy) => policy.table === table.name);
        return (
          <article key={table.name} className="policy-table" aria-label={`Table ${table.name}`}>
            <header>
              <h3>{table.name}</h3>
              {table.row_level_security ? (
                <span className="badge on">RLS on</span>
              ) : (
                <span className="badge off">RLS off</span>
              )}
              <div className="actions">
                {table.row_level_security ? (
                  pending?.kind === 'disable' && pending.table === table.name ? (
                    <>
                      <button
                        type="button"
                        className="danger"
                        disabled={working}
                        onClick={() => void confirmPending(pending)}
                      >
                        Confirm: anyone with access sees every row
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPending(null);
                        }}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPending({ kind: 'disable', table: table.name });
                      }}
                    >
                      Disable RLS
                    </button>
                  )
                ) : (
                  <button type="button" disabled={working} onClick={() => void enable(table.name)}>
                    Enable RLS
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditing({ table: table.name, original: null });
                  }}
                >
                  New policy
                </button>
              </div>
            </header>
            {!table.row_level_security && (
              <p className="warning">
                Row level security is off: its policies are ignored, and any role granted the table
                reads and writes every row.
              </p>
            )}
            {table.row_level_security && policies.length === 0 && (
              <p className="muted">
                No policy: only service_role and the table owner can read or write its rows.
              </p>
            )}
            {policies.length > 0 && (
              <ul className="policy-list">
                {policies.map((policy) => (
                  <li key={policy.name}>
                    <div>
                      <strong>{policy.name}</strong>
                      <span className="policy-meta">
                        {commandLabel(policy)} · {policy.roles.join(', ')}
                        {!policy.permissive && ' · restrictive'}
                      </span>
                      {policy.using !== null && (
                        <code>
                          <span>using</span> {policy.using}
                        </code>
                      )}
                      {policy.with_check !== null && (
                        <code>
                          <span>with check</span> {policy.with_check}
                        </code>
                      )}
                    </div>
                    <div className="actions">
                      {pending?.kind === 'drop' &&
                      pending.policy.table === policy.table &&
                      pending.policy.name === policy.name ? (
                        <>
                          <button
                            type="button"
                            className="danger"
                            disabled={working}
                            onClick={() => void confirmPending(pending)}
                          >
                            Confirm deletion
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPending(null);
                            }}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditing({ table: table.name, original: policy });
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPending({ kind: 'drop', policy });
                            }}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {editing?.table === table.name && (
              <PolicyEditor
                key={editing.original?.name ?? 'new'}
                schema={schema}
                table={table}
                original={editing.original}
                onCancel={() => {
                  setEditing(null);
                }}
                onSave={async (sql) => {
                  const failure = await apply(sql);
                  if (failure === null) {
                    setEditing(null);
                  }
                  return failure;
                }}
              />
            )}
          </article>
        );
      })}
    </section>
  );
}
