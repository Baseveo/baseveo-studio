import { column } from '../test-support/tables';
import {
  addCheckSql,
  addColumnSql,
  addForeignKeySql,
  addUniqueSql,
  changeColumnSql,
  createTableSql,
  dropColumnSql,
  dropConstraintSql,
  dropTableSql,
  primaryKeySql,
  realtimeSql,
  renameTableSql,
  rewritesValues,
  rowLevelSecuritySql,
  type NewColumnDraft,
} from './tableSql';

const hostile = 'x"; drop table y; --';
const quoted = '"x""; drop table y; --"';

function draft(name: string, overrides: Partial<NewColumnDraft> = {}): NewColumnDraft {
  return {
    name,
    type: 'text',
    default: '',
    nullable: true,
    identity: false,
    primaryKey: false,
    unique: false,
    ...overrides,
  };
}

describe('createTableSql', () => {
  it('writes the columns, then row level security and Realtime', () => {
    const id = draft('id', { type: 'bigint', nullable: false, identity: true, primaryKey: true });

    expect(
      createTableSql('public', {
        name: hostile,
        columns: [
          id,
          draft('email', { nullable: false, unique: true }),
          draft('at', { type: 'timestamptz', default: 'now()' }),
        ],
        rowLevelSecurity: true,
        realtime: true,
      }),
    ).toBe(
      [
        `create table "public".${quoted} (`,
        '  "id" bigint generated always as identity primary key,',
        '  "email" text not null unique,',
        '  "at" timestamptz default now()',
        ');',
        `alter table "public".${quoted} enable row level security;`,
        `alter publication baseveo_realtime add table "public".${quoted};`,
      ].join('\n'),
    );
  });

  it('puts a key of several columns apart, and leaves out what is off', () => {
    expect(
      createTableSql('public', {
        name: 'lines',
        columns: [draft('a', { primaryKey: true }), draft('b', { primaryKey: true })],
        rowLevelSecurity: false,
        realtime: false,
      }),
    ).toBe(
      'create table "public"."lines" (\n  "a" text,\n  "b" text,\n  primary key ("a", "b")\n);',
    );
  });

  it('does not let a comment in a default hide what follows', () => {
    expect(addColumnSql('public', 't', draft('a', { default: '1 -- one', nullable: false }))).toBe(
      'alter table "public"."t" add column "a" text default 1 -- one\n not null;',
    );
  });
});

describe('changes to a table', () => {
  it('quote every name', () => {
    expect([
      renameTableSql('s', hostile, hostile),
      dropTableSql('s', hostile),
      rowLevelSecuritySql('s', hostile, false),
      realtimeSql('s', hostile, false),
      dropColumnSql('s', hostile, hostile),
      dropConstraintSql('s', hostile, hostile),
      addUniqueSql('s', hostile, hostile, ['a', hostile]),
      addCheckSql('s', hostile, '', 'price > 0'),
    ]).toEqual([
      `alter table "s".${quoted} rename to ${quoted};`,
      `drop table "s".${quoted};`,
      `alter table "s".${quoted} disable row level security;`,
      `alter publication baseveo_realtime drop table "s".${quoted};`,
      `alter table "s".${quoted} drop column ${quoted};`,
      `alter table "s".${quoted} drop constraint ${quoted};`,
      `alter table "s".${quoted} add constraint ${quoted} unique ("a", ${quoted});`,
      `alter table "s".${quoted} add check (price > 0);`,
    ]);
  });

  it('replace the primary key in one statement', () => {
    expect(primaryKeySql('public', 't', 't_pkey', ['a', 'b'])).toBe(
      'alter table "public"."t"\n  drop constraint "t_pkey",\n  add primary key ("a", "b");',
    );
    expect(primaryKeySql('public', 't', null, ['a'])).toBe(
      'alter table "public"."t"\n  add primary key ("a");',
    );
  });

  it('reference another table', () => {
    expect(
      addForeignKeySql('public', 'todos', 'owner', {
        columns: ['owner_id'],
        referencedSchema: 'auth',
        referencedTable: hostile,
        referencedColumns: ['id'],
        onDelete: 'cascade',
        onUpdate: 'no action',
      }),
    ).toBe(
      `alter table "public"."todos" add constraint "owner" foreign key ("owner_id")\n  references "auth".${quoted} ("id")\n  on delete cascade on update no action;`,
    );
  });
});

describe('changeColumnSql', () => {
  const price = column('price', 'integer', { default: '0', nullable: false });
  const same = { name: 'price', type: 'integer', default: '0', nullable: false };

  it('writes only what changes', () => {
    expect(changeColumnSql('public', 't', price, same, '')).toBe('');
    expect(
      changeColumnSql(
        'public',
        't',
        price,
        { ...same, default: '', nullable: true, name: 'cost' },
        '',
      ),
    ).toBe(
      'alter table "public"."t"\n  alter column "price" drop default,\n  alter column "price" drop not null;\nalter table "public"."t" rename column "price" to "cost";',
    );
  });

  it('sets the default apart while the type changes', () => {
    expect(changeColumnSql('public', 't', price, { ...same, type: 'text' }, 'price::text')).toBe(
      'alter table "public"."t"\n  alter column "price" drop default,\n  alter column "price" type text using price::text,\n  alter column "price" set default 0;',
    );
  });
});

describe('rewritesValues', () => {
  it.each([
    ['integer', 'bigint', true],
    ['character varying(20)', 'varchar(10)', true],
    ['text', 'varchar(10)', true],
    ['character varying(20)', 'varchar(40)', false],
    ['character varying(20)', 'text', false],
    ['integer', 'integer', false],
  ])('%s to %s: %s', (from, to, expected) => {
    expect(rewritesValues(from, to)).toBe(expected);
  });
});
