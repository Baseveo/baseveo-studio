import type { Column, Table } from '../api/schemas';
import { buildInsert, buildUpdate, canEditRows, fieldsFromRow, rowKey } from './rowValues';

function column(name: string, type = 'text', overrides: Partial<Column> = {}): Column {
  return {
    name,
    type,
    nullable: true,
    default: null,
    identity: false,
    generated: false,
    ...overrides,
  };
}

function table(overrides: Partial<Table> = {}): Table {
  return {
    name: 'todos',
    kind: 'table',
    row_level_security: false,
    estimated_rows: null,
    primary_key: ['id'],
    columns: [column('id', 'bigint'), column('title')],
    foreign_keys: [],
    unique_constraints: [],
    constraints: [],
    realtime: false,
    ...overrides,
  };
}

describe('canEditRows', () => {
  it('allows tables with a primary key', () => {
    expect(canEditRows(table())).toBe(true);
  });

  it('refuses tables without a primary key', () => {
    expect(canEditRows(table({ primary_key: [] }))).toBe(false);
  });

  it('refuses views', () => {
    expect(canEditRows(table({ kind: 'view' }))).toBe(false);
  });
});

describe('buildInsert', () => {
  it('leaves empty fields out so column defaults apply', () => {
    const columns = [column('id', 'bigint'), column('title')];

    const conversion = buildInsert(columns, {
      id: { text: '', isNull: false },
      title: { text: 'milk', isNull: false },
    });

    expect(conversion).toEqual({ ok: true, values: { title: 'milk' } });
  });

  it('sends NULL when the field is marked null', () => {
    const conversion = buildInsert([column('title')], { title: { text: '', isNull: true } });

    expect(conversion).toEqual({ ok: true, values: { title: null } });
  });

  it('sends a document as typed, with every digit of its numbers', () => {
    const conversion = buildInsert([column('tags', 'jsonb')], {
      tags: { text: '["a", 12345678901234567890]', isNull: false },
    });

    expect(conversion).toEqual({ ok: true, values: { tags: '["a", 12345678901234567890]' } });
  });

  it('accepts an array as JSON or as Postgres writes it', () => {
    const columns = [column('a', 'text[]'), column('b', 'integer[]')];

    const conversion = buildInsert(columns, {
      a: { text: '["x,y", null]', isNull: false },
      b: { text: '{1,2}', isNull: false },
    });

    expect(conversion).toEqual({ ok: true, values: { a: '{"x,y",NULL}', b: '{1,2}' } });
  });

  it('reports invalid JSON with the column name', () => {
    const conversion = buildInsert([column('tags', 'jsonb')], {
      tags: { text: '[a', isNull: false },
    });

    expect(conversion).toEqual({ ok: false, error: 'Invalid JSON in column tags.' });
  });
});

describe('buildUpdate', () => {
  it('sends only the fields that changed', () => {
    const columns = [column('id', 'bigint'), column('title'), column('done', 'boolean')];
    const original = { id: 4, title: 'milk', done: false };
    const fields = { ...fieldsFromRow(columns, original), done: { text: 'true', isNull: false } };

    const conversion = buildUpdate(columns, original, fields);

    expect(conversion).toEqual({ ok: true, values: { done: 'true' } });
  });

  it('sends NULL when a filled field is cleared to null', () => {
    const columns = [column('title')];
    const original = { title: 'milk' };

    const conversion = buildUpdate(columns, original, { title: { text: 'milk', isNull: true } });

    expect(conversion).toEqual({ ok: true, values: { title: null } });
  });
});

describe('rowKey', () => {
  it('takes the primary key columns of the row', () => {
    const key = rowKey(
      table({
        primary_key: ['shop', 'id'],
        columns: [column('shop'), column('id', 'bigint'), column('title')],
      }),
      {
        shop: 'paris',
        id: 7,
        title: 'x',
      },
    );

    expect(key).toEqual({ shop: 'paris', id: '7' });
  });
});
