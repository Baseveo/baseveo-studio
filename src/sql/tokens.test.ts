import { splitStatements, tokenize } from './tokens';

const texts = (script: string) => tokenize(script).map((token) => token.text);
const statements = (script: string) =>
  splitStatements(tokenize(script)).map((tokens) => tokens.map((token) => token.text).join(' '));

describe('tokenize', () => {
  it.each([
    ['select 1 -- drop table x\n+ 2', ['select', '1', '+', '2']],
    ['a /* one /* nested */ still */ b', ['a', 'b']],
    ["'it''s; ok' x", ["'it''s; ok'", 'x']],
    ["E'a\\'; b' x", ["E'a\\'; b'", 'x']],
    ["'a\\' x", ["'a\\'", 'x']],
    ['"a "" b" x', ['"a "" b"', 'x']],
    ['$$ a; $1 $$ x', ['$$ a; $1 $$', 'x']],
    ['$f$ $$ ; $$ $f$ x', ['$f$ $$ ; $$ $f$', 'x']],
    ['a$b$c $1', ['a$b$c', '$', '1']],
    ["'not closed", ["'not closed"]],
    ['/* not closed', []],
    ['été.x', ['été', '.', 'x']],
  ])('reads %j as Postgres does', (script, expected) => {
    expect(texts(script)).toEqual(expected);
  });
});

describe('splitStatements', () => {
  it('splits at the semicolons that end a statement', () => {
    expect(statements(";select ';' ; ; select 2")).toEqual(["select ';'", 'select 2']);
  });

  it('keeps the body of an SQL function whole', () => {
    expect(
      statements(
        'create function f() begin atomic select case when a then b end; select 2; end; select 3',
      ),
    ).toEqual([
      'create function f ( ) begin atomic select case when a then b end ; select 2 ; end',
      'select 3',
    ]);
  });
});
