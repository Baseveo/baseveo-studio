import { destructiveStatements } from './destructive';

describe('destructiveStatements', () => {
  it.each([
    'delete from orders',
    'DROP TABLE x',
    'truncate orders',
    'update orders set paid = true',
    'alter table orders drop column total',
    'alter table orders drop total',
    'delete from orders using (select id from old where id > 1) o',
    'with gone as (delete from orders returning id) select * from gone where id > 1',
    'with a as (select 1 where true) update orders set paid = true',
    'explain analyze delete from orders',
    'explain (analyze, format json) delete from orders',
    'explain analyze verbose update orders set paid = true',
  ])('flags %s', (script) => {
    expect(destructiveStatements(script)).toHaveLength(1);
  });

  it.each([
    'delete from orders where id = 1',
    'update orders set paid = true where id = 1',
    '-- drop table x',
    "select 'drop table'",
    'select "drop" from x',
    'do $$ begin delete from orders; end $$',
    'explain delete from orders',
    'alter table orders drop constraint positive',
    'alter table orders alter column total drop not null',
    'select * from orders for update',
    'insert into orders values (1) on conflict (id) do update set id = 2',
    'create trigger t before update on orders for each row execute function f()',
    'create policy p on orders for delete using (true)',
    'grant update on orders to authenticated',
    'alter default privileges revoke delete on tables from anon',
  ])('lets through %s', (script) => {
    expect(destructiveStatements(script)).toEqual([]);
  });

  it('says where each statement is', () => {
    expect(
      destructiveStatements('select 1;\n-- all\ndelete\n  from orders;\ndrop table a'),
    ).toEqual([
      { line: 3, text: 'delete from orders', reason: 'deletes every row: it has no WHERE' },
      { line: 5, text: 'drop table a', reason: 'removes an object and what it holds' },
    ]);
  });
});
