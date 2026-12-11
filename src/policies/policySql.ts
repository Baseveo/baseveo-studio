/**
 * The SQL of the policy editor. Studio writes the statements and shows them before they run,
 * so that what changes in the database is plain to read and can be copied into a migration.
 * @module
 */
import type { Column, Policy } from '../api/schemas';

/** A command a policy applies to. */
export type PolicyCommand = Policy['command'];

/** A policy as the editor fills it in. */
export interface PolicyDraft {
  readonly name: string;
  readonly command: PolicyCommand;
  readonly permissive: boolean;
  /** Role names; "public" means every role. */
  readonly roles: readonly string[];
  /** Which rows the command sees; empty means no USING clause. */
  readonly using: string;
  /** What new and changed rows must satisfy; empty means no WITH CHECK clause. */
  readonly withCheck: string;
}

/** Whether a command takes a USING clause, a WITH CHECK clause, or both. */
export function clausesOf(command: PolicyCommand): { using: boolean; withCheck: boolean } {
  return {
    using: command !== 'INSERT',
    withCheck: command === 'INSERT' || command === 'UPDATE' || command === 'ALL',
  };
}

/** Quotes a name for SQL, so that any name, mixed case and quotes included, stays one name. */
export function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

function tableName(schema: string, table: string): string {
  return `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
}

function roleList(roles: readonly string[]): string {
  // PUBLIC is a keyword, not a role: quoted, it would name a role called "public".
  return roles.map((role) => (role === 'public' ? 'public' : quoteIdentifier(role))).join(', ');
}

/** The CREATE POLICY statement of draft on schema.table. */
export function createPolicySql(schema: string, table: string, draft: PolicyDraft): string {
  const clauses = clausesOf(draft.command);
  const lines = [
    `create policy ${quoteIdentifier(draft.name)} on ${tableName(schema, table)}`,
    `  as ${draft.permissive ? 'permissive' : 'restrictive'}`,
    `  for ${draft.command.toLowerCase()}`,
    `  to ${roleList(draft.roles.length === 0 ? ['public'] : draft.roles)}`,
  ];
  if (clauses.using && draft.using.trim() !== '') {
    lines.push(`  using (${draft.using.trim()})`);
  }
  if (clauses.withCheck && draft.withCheck.trim() !== '') {
    lines.push(`  with check (${draft.withCheck.trim()})`);
  }
  return `${lines.join('\n')};`;
}

/** The DROP POLICY statement of policy. */
export function dropPolicySql(schema: string, policy: Pick<Policy, 'name' | 'table'>): string {
  return `drop policy ${quoteIdentifier(policy.name)} on ${tableName(schema, policy.table)};`;
}

/**
 * Replaces original with draft. ALTER POLICY cannot change the command, so the policy is dropped
 * and created again; the script runs in one transaction, so the table is never left without it.
 */
export function replacePolicySql(schema: string, original: Policy, draft: PolicyDraft): string {
  return `${dropPolicySql(schema, original)}\n${createPolicySql(schema, original.table, draft)}`;
}

/** Turns row level security on or off for schema.table. */
export function rowLevelSecuritySql(schema: string, table: string, enabled: boolean): string {
  return `alter table ${tableName(schema, table)} ${enabled ? 'enable' : 'disable'} row level security;`;
}

/** The draft that edits policy. */
export function draftOf(policy: Policy): PolicyDraft {
  return {
    name: policy.name,
    command: policy.command,
    permissive: policy.permissive,
    roles: policy.roles,
    using: policy.using ?? '',
    withCheck: policy.with_check ?? '',
  };
}

/** A starting point offered for a new policy. */
export interface PolicyTemplate {
  readonly label: string;
  readonly draft: PolicyDraft;
}

/**
 * The column that holds the owner of a row: a uuid column named like an owner, which
 * baseveo.user_id() is compared with. Null when the table has none.
 */
export function ownerColumn(columns: readonly Column[]): string | null {
  const uuids = columns.filter((column) => column.type === 'uuid');
  const named = uuids.find((column) =>
    ['owner', 'owner_id', 'user_id', 'author_id', 'created_by'].includes(column.name),
  );
  return (named ?? uuids[0])?.name ?? null;
}

/** Templates for a new policy on table; owner templates only when it has an owner column. */
export function templatesFor(table: string, columns: readonly Column[]): PolicyTemplate[] {
  const templates: PolicyTemplate[] = [
    {
      label: 'Signed-in users read all',
      draft: {
        name: `signed-in users read ${table}`,
        command: 'SELECT',
        permissive: true,
        roles: ['authenticated'],
        using: 'true',
        withCheck: '',
      },
    },
  ];
  const owner = ownerColumn(columns);
  if (owner !== null) {
    const ownRows = `${quoteIdentifier(owner)} = baseveo.user_id()`;
    templates.push(
      {
        label: 'Users read their own rows',
        draft: {
          name: `users read their own ${table}`,
          command: 'SELECT',
          permissive: true,
          roles: ['authenticated'],
          using: ownRows,
          withCheck: '',
        },
      },
      {
        label: 'Users add their own rows',
        draft: {
          name: `users add their own ${table}`,
          command: 'INSERT',
          permissive: true,
          roles: ['authenticated'],
          using: '',
          withCheck: ownRows,
        },
      },
      {
        label: 'Users change their own rows',
        draft: {
          name: `users change their own ${table}`,
          command: 'UPDATE',
          permissive: true,
          roles: ['authenticated'],
          using: ownRows,
          withCheck: ownRows,
        },
      },
    );
  }
  templates.push({
    label: 'Anyone reads',
    draft: {
      name: `anyone reads ${table}`,
      command: 'SELECT',
      permissive: true,
      roles: ['anon', 'authenticated'],
      using: 'true',
      withCheck: '',
    },
  });
  return templates;
}
