import {
  arrayLiteral,
  deleteStatement,
  insertStatement,
  qualifiedName,
  updateStatement,
} from './sql';

const hostile = 'x"; DROP TABLE y; --';

describe('names', () => {
  it('stay names, whatever they hold', () => {
    expect(qualifiedName('My Schema', hostile)).toBe('"My Schema"."x""; DROP TABLE y; --"');
  });
});

describe('statements', () => {
  it('keep the values out of the SQL', () => {
    expect(insertStatement('public', 'todos', { title: hostile, done: null })).toEqual({
      query: 'INSERT INTO "public"."todos" ("title", "done") VALUES ($1, $2) RETURNING *',
      params: [hostile, null],
    });
    expect(updateStatement('public', 'todos', { shop: '1', id: '2' }, { [hostile]: 'a' })).toEqual({
      query:
        'UPDATE "public"."todos" SET "x""; DROP TABLE y; --" = $1 WHERE "shop" = $2 AND "id" = $3',
      params: ['a', '1', '2'],
    });
    expect(deleteStatement('public', 'todos', { id: hostile })).toEqual({
      query: 'DELETE FROM "public"."todos" WHERE "id" = $1',
      params: [hostile],
    });
  });

  it('insert a row of defaults', () => {
    expect(insertStatement('public', 'todos', {}).query).toBe(
      'INSERT INTO "public"."todos" DEFAULT VALUES RETURNING *',
    );
  });
});

describe('arrayLiteral', () => {
  it('keeps separators, quotes, empty texts and missing elements', () => {
    expect(arrayLiteral(['a,b', 'c"d', '\\', '', 'NULL', null, 1, true])).toBe(
      String.raw`{"a,b","c\"d","\\","","NULL",NULL,"1","true"}`,
    );
    expect(arrayLiteral([])).toBe('{}');
  });

  it('writes the other dimensions, and documents as JSON', () => {
    expect(arrayLiteral([[1, 2], [3]])).toBe('{{"1","2"},{"3"}}');
    expect(arrayLiteral([{ a: [1] }, 'text'], true)).toBe(String.raw`{"{\"a\":[1]}","\"text\""}`);
  });
});
