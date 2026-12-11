import type { Policy } from '../api/schemas';
import { column } from '../test-support/tables';
import {
  createPolicySql,
  ownerColumn,
  replacePolicySql,
  rowLevelSecuritySql,
  templatesFor,
  type PolicyDraft,
} from './policySql';

const readOwn: PolicyDraft = {
  name: 'read own todos',
  command: 'SELECT',
  permissive: true,
  roles: ['authenticated'],
  using: 'owner = baseveo.user_id()',
  withCheck: 'ignored for select',
};

describe('createPolicySql', () => {
  it('writes a select policy with its USING clause only', () => {
    expect(createPolicySql('public', 'todos', readOwn)).toBe(
      [
        'create policy "read own todos" on "public"."todos"',
        '  as permissive',
        '  for select',
        '  to "authenticated"',
        '  using (owner = baseveo.user_id());',
      ].join('\n'),
    );
  });

  it('writes an insert policy with its WITH CHECK clause only', () => {
    const sql = createPolicySql('public', 'todos', {
      ...readOwn,
      command: 'INSERT',
      withCheck: 'owner = baseveo.user_id()',
    });

    expect(sql).toContain('with check (owner = baseveo.user_id())');
    expect(sql).not.toContain('using');
  });

  it('keeps names with quotes and capitals as one name', () => {
    const sql = createPolicySql('Shop', 'my "orders"', {
      ...readOwn,
      name: 'x"; drop table y; --',
    });

    expect(sql).toContain('create policy "x""; drop table y; --" on "Shop"."my ""orders"""');
  });

  it('writes PUBLIC as the keyword, and every role when none is chosen', () => {
    expect(createPolicySql('public', 'todos', { ...readOwn, roles: ['public'] })).toContain(
      '  to public\n',
    );
    expect(createPolicySql('public', 'todos', { ...readOwn, roles: [] })).toContain(
      '  to public\n',
    );
  });

  it('marks a restrictive policy', () => {
    expect(createPolicySql('public', 'todos', { ...readOwn, permissive: false })).toContain(
      '  as restrictive\n',
    );
  });
});

describe('replacePolicySql', () => {
  it('drops the policy under its old name before creating the new one', () => {
    const original: Policy = {
      table: 'todos',
      name: 'old name',
      command: 'SELECT',
      permissive: true,
      roles: ['authenticated'],
      using: 'true',
      with_check: null,
    };

    const sql = replacePolicySql('public', original, readOwn);

    expect(sql.split('\n')[0]).toBe('drop policy "old name" on "public"."todos";');
    expect(sql).toContain('create policy "read own todos"');
  });
});

describe('rowLevelSecuritySql', () => {
  it('turns row level security on and off', () => {
    expect(rowLevelSecuritySql('public', 'todos', true)).toBe(
      'alter table "public"."todos" enable row level security;',
    );
    expect(rowLevelSecuritySql('public', 'todos', false)).toBe(
      'alter table "public"."todos" disable row level security;',
    );
  });
});

describe('templatesFor', () => {
  it('offers the owner templates on the uuid column named like an owner', () => {
    const columns = [column('id', 'uuid'), column('user_id', 'uuid'), column('title')];

    const labels = templatesFor('notes', columns).map((template) => template.label);

    expect(ownerColumn(columns)).toBe('user_id');
    expect(labels).toContain('Users read their own rows');
  });

  it('leaves out the owner templates when no column can hold a user', () => {
    const labels = templatesFor('notes', [column('title')]).map((template) => template.label);

    expect(labels).toEqual(['Signed-in users read all', 'Anyone reads']);
  });
});
