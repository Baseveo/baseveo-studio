import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { column, todosTable } from '../test-support/tables';
import { csvField, exportHeader, exportRows, readEveryRow } from './rowExport';
import { defaultRowQuery } from './rowQuery';

const notes = {
  ...todosTable,
  name: 'My "notes"',
  columns: [
    column('id', 'bigint', { identity: true }),
    column("it's", 'text'),
    column('meta', 'jsonb'),
    column('tags', 'text[]'),
    column('size', 'integer', { generated: true }),
  ],
};

describe('csvField', () => {
  it('keeps a missing value and an empty text apart', () => {
    expect([null, '', 'NULL'].map(csvField)).toEqual(['', '""', 'NULL']);
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(csvField('a "b", c')).toBe('"a ""b"", c"');
    expect(csvField('a\r\nb')).toBe('"a\r\nb"');
  });
});

describe('exportRows', () => {
  const rows = [
    { id: '1', "it's": "l'été \\ 1\n2", meta: '{"a": 1.10}', tags: ['a,b', null], size: 3 },
    { id: '2', "it's": '', meta: null, tags: [], size: null },
  ];

  it('writes CSV with a header and CRLF', () => {
    expect(exportHeader('csv', notes) + exportRows('csv', 'public', notes, rows)).toBe(
      [
        "id,it's,meta,tags,size",
        '1,"l\'été \\ 1\n2","{""a"": 1.10}","[""a,b"",null]",3',
        '2,"",,[],',
        '',
      ].join('\r\n'),
    );
  });

  it('writes one INSERT per line, without the generated columns', () => {
    const target = `INSERT INTO "public"."My ""notes""" ("id", "it's", "meta", "tags") OVERRIDING SYSTEM VALUE VALUES`;
    expect(exportRows('sql', 'public', notes, rows)).toBe(
      [
        String.raw`${target} ('1', E'l''été \\ 1\n2', '{"a": 1.10}', '{"a,b",NULL}');`,
        `${target} ('2', '', NULL, '{}');`,
        '',
      ].join('\n'),
    );
  });
});

describe('readEveryRow', () => {
  const page = (first: number, length: number) =>
    Array.from({ length }, (_, index) => ({ id: first + index }));

  it('follows the filters and sort, and the rows received rather than those asked for', async () => {
    const fake = fakeFetch({
      'GET /rest/v1/todos': [
        { body: page(0, 2), headers: { 'Content-Range': '0-1/5' } },
        { body: page(2, 2) },
        { body: page(4, 1) },
      ],
    });
    const seen: unknown[] = [];

    const end = await readEveryRow(
      testClient(fake.fetch),
      todosTable,
      {
        filters: [{ column: 'title', operator: 'like', value: 'm*' }],
        order: [{ column: 'title', direction: 'desc' }],
      },
      new AbortController().signal,
      (rows) => seen.push(...rows),
    );

    expect(end).toEqual({ kind: 'done' });
    expect(seen).toEqual(page(0, 5));
    expect(fake.calls.map(({ url }) => url.searchParams.get('offset'))).toEqual(['0', '2', '4']);
    for (const { url } of fake.calls) {
      expect(url.searchParams.get('title')).toBe('like.m*');
      expect(url.searchParams.get('order')).toBe('title.desc,id.asc');
    }
    expect(fake.calls.map(({ headers }) => headers['Prefer'])).toEqual([
      'count=exact',
      undefined,
      undefined,
    ]);
  });

  it('does not start on a table that is too large', async () => {
    const fake = fakeFetch({
      'GET /rest/v1/todos': { body: page(0, 9), headers: { 'Content-Range': '0-8/100001' } },
    });
    const onRows = vi.fn();

    const end = await readEveryRow(
      testClient(fake.fetch),
      todosTable,
      defaultRowQuery,
      new AbortController().signal,
      onRows,
    );

    expect(end).toEqual({ kind: 'too-many', total: 100_001 });
    expect(onRows).not.toHaveBeenCalled();
  });

  it('sorts a view by every column that has an order', async () => {
    const fake = fakeFetch({ 'GET /rest/v1/My%20%22notes%22': { body: [] } });

    await readEveryRow(
      testClient(fake.fetch),
      { ...notes, kind: 'view', primary_key: [] },
      defaultRowQuery,
      new AbortController().signal,
      () => undefined,
    );

    expect(fake.calls[0]?.url.searchParams.get('order')).toBe("id.asc,it's.asc,size.asc");
  });
});
