import type { Table } from '../api/schemas';
import type { SqlValues } from '../database/sql';
import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { column, todosTable } from '../test-support/tables';
import { parseCsv, type CsvRecord } from './csv';
import { exportHeader, exportRows } from './rowExport';
import {
  importStatement,
  mapByName,
  maxImportBytes,
  planBatches,
  readTextFile,
  runImport,
  type ImportPlan,
} from './rowImport';

const [id, title, done] = todosTable.columns;
if (id === undefined || title === undefined || done === undefined) {
  throw new Error('the todos table has three columns');
}

const plan: ImportPlan = {
  schema: 'public',
  table: 'todos',
  mapping: [title, done],
  emptyAs: 'null',
};

const records = (count: number, value = 'x'): CsvRecord[] =>
  Array.from({ length: count }, (_, index) => ({ line: index + 2, fields: [value, null] }));

describe('mapByName', () => {
  it('ignores case, prefers the exact name and uses each column once', () => {
    const lower = column('title');
    const upper = column('Title');

    expect(mapByName(['TITLE', 'Title', 'title', 'other', null], [lower, upper])).toEqual([
      lower,
      upper,
      null,
      null,
      null,
    ]);
  });
});

describe('importStatement', () => {
  it('reads an empty field as chosen, and "" as an empty text', () => {
    const record = { line: 2, fields: [null, ''] };

    expect(importStatement(plan, record).params).toEqual([null, '']);
    expect(importStatement({ ...plan, emptyAs: 'text' }, record).params).toEqual(['', '']);
  });

  it('keeps identity values and leaves out what is ignored', () => {
    expect(
      importStatement({ ...plan, mapping: [id, null] }, { line: 2, fields: ['7', 'x'] }),
    ).toEqual({
      query: 'INSERT INTO "public"."todos" ("id") OVERRIDING SYSTEM VALUE VALUES ($1)',
      params: ['7'],
    });
  });
});

describe('planBatches', () => {
  it('puts 500 rows in a batch', () => {
    const planned = planBatches(plan, records(10_000));

    expect(planned.ok && planned.batches).toHaveLength(20);
    expect(planned.ok && planned.batches.at(-1)).toEqual({ start: 9500, end: 10_000 });
  });

  it('cuts sooner when the request would be too large', () => {
    // 3 bytes a character in UTF-8, 300 kB a row.
    const planned = planBatches(plan, records(7, '€'.repeat(100_000)));

    expect(planned.ok && planned.batches.map(({ end }) => end)).toEqual([3, 6, 7]);
  });

  it.each([
    [
      'a row too large',
      [{ line: 9, fields: ['x'.repeat(1024 * 1024), null] }],
      'Line 9 is too large',
    ],
    ['a row of another width', [{ line: 9, fields: ['x'] }], 'Line 9 has 1 fields'],
    ['too many rows', records(100_001), '100,001 rows'],
  ])('refuses %s before anything is written', (_name, rows, error) => {
    expect(planBatches(plan, rows)).toEqual({
      ok: false,
      error: expect.stringContaining(error) as string,
    });
  });
});

describe('readTextFile', () => {
  it('refuses a file over 50 MB without reading it, and one that is not UTF-8', async () => {
    const large = new File(['x'], 'a.csv');
    Object.defineProperty(large, 'size', { value: maxImportBytes + 1 });
    const latin = new File([new Uint8Array([0xe9])], 'b.csv');

    expect(await readTextFile(large)).toMatchObject({ ok: false });
    expect(await readTextFile(latin)).toMatchObject({
      ok: false,
      error: expect.stringContaining('UTF-8') as string,
    });
  });

  it('drops the byte order mark', async () => {
    const file = new File([new Uint8Array([0xef, 0xbb, 0xbf, 0x61])], 'a.csv');

    expect(await readTextFile(file)).toEqual({ ok: true, text: 'a' });
  });
});

describe('runImport', () => {
  async function run(answers: Parameters<typeof fakeFetch>[0][string], cancelled = () => false) {
    const fake = fakeFetch({ 'POST /meta/v1/query': answers });
    const rows = records(1500);
    const planned = planBatches(plan, rows);
    const progress: number[] = [];
    const end = await runImport(
      testClient(fake.fetch),
      plan,
      rows,
      planned.ok ? planned.batches : [],
      cancelled,
      (imported) => progress.push(imported),
    );
    return { end, progress, calls: fake.calls };
  }
  const fine = { body: { results: [] } };

  it('names the line that is refused and what is already in the table', async () => {
    const { end, calls } = await run([
      fine,
      fine,
      { status: 400, body: { error: 'query_failed', message: 'duplicate key', statement: 232 } },
    ]);

    expect(end).toEqual({
      imported: 1000,
      lastLine: 1001,
      failure: { message: 'Line 1234: duplicate key', record: { line: 1234, fields: ['x', null] } },
    });
    expect(calls).toHaveLength(3);
  });

  it('names the batch when no line is at fault, and doubts when the answer is lost', async () => {
    const refused = await run({
      status: 400,
      body: { error: 'query_failed', message: 'deferred check' },
    });
    const lost = await run([
      fine,
      { status: 504, body: { error: 'gateway_timeout', message: 'x' } },
    ]);

    expect(refused.end.failure?.message).toBe('Lines 2 to 501: deferred check');
    expect(lost.end.imported).toBe(500);
    expect(lost.end.failure?.message).toContain('not known whether lines 502 to 1001');
  });

  it('stops after the batch under way when cancelled', async () => {
    let batches = 0;
    const { end, progress } = await run(fine, () => batches++ === 1);

    expect(progress).toEqual([500]);
    expect(end).toEqual({ imported: 500, lastLine: 501, failure: null });
  });
});

describe('an exported file', () => {
  it('imports back as the same values, missing ones and empty texts included', () => {
    const table: Table = {
      ...todosTable,
      columns: [
        column('id', 'bigint'),
        column('note'),
        column('tags', 'text[]'),
        column('meta', 'jsonb'),
      ],
    };
    const rows = [
      { id: '9007199254740993', note: '', tags: ['a,b', null, ''], meta: 'null' },
      { id: '2', note: null, tags: null, meta: null },
      { id: '3', note: 'NULL\r\n"x"', tags: [], meta: '{"a": 1.10}' },
    ];
    const reading = parseCsv(
      exportHeader('csv', table) + exportRows('csv', 'public', table, rows),
      ',',
    );
    const [header, ...body] = reading.ok ? reading.records : [];
    const mapping = mapByName(header?.fields ?? [], table.columns);

    const values = body.map((record) => importStatement({ ...plan, mapping }, record).params);

    const expected: SqlValues[string][][] = [
      ['9007199254740993', '', '{"a,b",NULL,""}', 'null'],
      ['2', null, null, null],
      ['3', 'NULL\r\n"x"', '{}', '{"a": 1.10}'],
    ];
    expect(values).toEqual(expected);
  });
});
