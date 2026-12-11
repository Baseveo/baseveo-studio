import { useState, type SubmitEvent } from 'react';

import type { Policy, Table } from '../api/schemas';
import {
  clausesOf,
  createPolicySql,
  draftOf,
  replacePolicySql,
  templatesFor,
  type PolicyCommand,
  type PolicyDraft,
} from './policySql';

const commands = [
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'ALL',
] as const satisfies readonly PolicyCommand[];

/** The roles offered as checkboxes; a policy's other roles are kept and shown too. */
const usualRoles = ['anon', 'authenticated', 'public'] as const;

const roleHints: Record<string, string> = {
  anon: 'requests with the anon key, not signed in',
  authenticated: 'signed-in users',
  public: 'every role',
};

interface PolicyEditorProps {
  readonly schema: string;
  readonly table: Table;
  /** The policy being changed, or null for a new one. */
  readonly original: Policy | null;
  /** Runs the SQL; resolves to an error message, or null once saved. */
  readonly onSave: (sql: string) => Promise<string | null>;
  readonly onCancel: () => void;
  /** Copies text to the clipboard; replaced in tests. */
  readonly copyText?: (text: string) => Promise<void>;
}

function emptyDraft(table: string): PolicyDraft {
  return {
    name: `new policy on ${table}`,
    command: 'SELECT',
    permissive: true,
    roles: ['authenticated'],
    using: '',
    withCheck: '',
  };
}

/** Form of one policy, with the SQL it will run shown below it. */
export function PolicyEditor({
  schema,
  table,
  original,
  onSave,
  onCancel,
  copyText = (text) => navigator.clipboard.writeText(text),
}: PolicyEditorProps) {
  const [draft, setDraft] = useState<PolicyDraft>(() =>
    original === null ? emptyDraft(table.name) : draftOf(original),
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const clauses = clausesOf(draft.command);
  const sql =
    original === null
      ? createPolicySql(schema, table.name, draft)
      : replacePolicySql(schema, original, draft);
  const roles = [
    ...usualRoles,
    ...draft.roles.filter((role) => !usualRoles.some((usual) => usual === role)),
  ];

  function change(update: Partial<PolicyDraft>) {
    setDraft((current) => ({ ...current, ...update }));
    setNotice(null);
  }

  function toggleRole(role: string, checked: boolean) {
    change({
      roles: checked ? [...draft.roles, role] : draft.roles.filter((existing) => existing !== role),
    });
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.name.trim() === '') {
      setError('Give the policy a name.');
      return;
    }
    setSaving(true);
    setError(await onSave(sql));
    setSaving(false);
  }

  async function copy() {
    try {
      await copyText(sql);
      setNotice(
        'SQL copied: paste it into a new migration (baseveo migration new) to keep it in Git.',
      );
    } catch {
      setNotice('The clipboard is not available: select the SQL and copy it.');
    }
  }

  return (
    <form
      className="policy-editor"
      aria-label={
        original === null ? `New policy on ${table.name}` : `Edit policy ${original.name}`
      }
      onSubmit={(event) => void submit(event)}
    >
      <h3>{original === null ? `New policy on ${table.name}` : `Edit ${original.name}`}</h3>
      {original === null && (
        <div className="policy-templates">
          <span>Start from</span>
          {templatesFor(table.name, table.columns).map((template) => (
            <button
              key={template.label}
              type="button"
              onClick={() => {
                change(template.draft);
              }}
            >
              {template.label}
            </button>
          ))}
        </div>
      )}
      <label>
        Name
        <input
          value={draft.name}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
          required
        />
      </label>
      <div className="policy-fields">
        <label>
          Command
          <select
            value={draft.command}
            onChange={(event) => {
              const command = commands.find((candidate) => candidate === event.target.value);
              if (command !== undefined) {
                change({ command });
              }
            }}
          >
            {commands.map((command) => (
              <option key={command}>{command}</option>
            ))}
          </select>
        </label>
        <label>
          Combined with the others
          <select
            value={draft.permissive ? 'permissive' : 'restrictive'}
            onChange={(event) => {
              change({ permissive: event.target.value === 'permissive' });
            }}
          >
            <option value="permissive">Permissive: any one of them is enough</option>
            <option value="restrictive">Restrictive: must also hold</option>
          </select>
        </label>
      </div>
      <fieldset>
        <legend>Roles</legend>
        {roles.map((role) => (
          <label key={role} className="checkbox">
            <input
              type="checkbox"
              checked={draft.roles.includes(role)}
              onChange={(event) => {
                toggleRole(role, event.target.checked);
              }}
            />
            <code>{role}</code>
            {roleHints[role] !== undefined && <small>{roleHints[role]}</small>}
          </label>
        ))}
      </fieldset>
      {clauses.using && (
        <label>
          Rows it applies to (USING)
          <textarea
            rows={2}
            value={draft.using}
            placeholder="owner = baseveo.user_id()"
            onChange={(event) => {
              change({ using: event.target.value });
            }}
          />
        </label>
      )}
      {clauses.withCheck && (
        <label>
          Rows it accepts (WITH CHECK)
          <textarea
            rows={2}
            value={draft.withCheck}
            placeholder="owner = baseveo.user_id()"
            onChange={(event) => {
              change({ withCheck: event.target.value });
            }}
          />
        </label>
      )}
      <figure className="policy-sql">
        <figcaption>SQL that will run, in one transaction</figcaption>
        <pre>{sql}</pre>
      </figure>
      {error !== null && <p role="alert">{error}</p>}
      {notice !== null && <p role="status">{notice}</p>}
      <div className="actions">
        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save policy'}
        </button>
        <button type="button" onClick={() => void copy()}>
          Copy SQL
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
