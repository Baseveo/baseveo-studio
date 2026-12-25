import { column } from '../test-support/tables';
import {
  canSortBy,
  defaultRowQuery,
  filterParameter,
  operatorsFor,
  parseRowQuery,
  selectList,
  splitList,
  stableOrder,
  toggleSort,
  writeRowQuery,
  type RowQuery,
} from './rowQuery';

describe('filterParameter', () => {
  it.each([
    ['eq', '4', 'eq.4'],
    ['neq', '4', 'neq.4'],
    ['gt', '4', 'gt.4'],
    ['gte', '4', 'gte.4'],
    ['lt', '4', 'lt.4'],
    ['lte', '4', 'lte.4'],
    ['like', 'mi*', 'like.mi*'],
    ['ilike', '*@acme.com', 'ilike.*@acme.com'],
    ['is', 'null', 'is.null'],
    ['in', '1, 2,3', 'in.("1","2","3")'],
  ] as const)('writes %s', (operator, value, expected) => {
    expect(filterParameter({ column: 'price', operator, value })).toEqual(['price', expected]);
  });

  it('keeps commas, quotes and backslashes inside the values of a list', () => {
    expect(
      filterParameter({
        column: 'name',
        operator: 'in',
        value: String.raw`"a, b", say ""hi"", c\d`,
      }),
    ).toEqual(['name', String.raw`in.("a, b","say \"\"hi\"\"","c\\d")`]);
  });

  it('filters a column named like a parameter of the rest service', () => {
    expect(filterParameter({ column: 'order', operator: 'eq', value: 'a,"b)' })).toEqual([
      'and',
      String.raw`(order.eq."a,\"b)")`,
    ]);
    expect(filterParameter({ column: 'limit', operator: 'is', value: 'null' })).toEqual([
      'and',
      '(limit.is.null)',
    ]);
  });
});

describe('splitList', () => {
  it('splits on the commas outside quotes', () => {
    expect(splitList('a, "b, ""c""" ,, d')).toEqual(['a', 'b, "c"', '', 'd']);
    expect(splitList('')).toEqual(['']);
    expect(splitList('a,')).toEqual(['a', '']);
  });
});

describe('operatorsFor', () => {
  it('offers patterns on text and comparisons on numbers and dates', () => {
    expect(operatorsFor('character varying(255)')).toContain('ilike');
    expect(operatorsFor('numeric(10,2)')).toContain('gte');
    expect(operatorsFor('timestamp(3) with time zone')).toContain('lt');
    expect(operatorsFor('bigint')).not.toContain('like');
    expect(operatorsFor('jsonb')).toEqual(['is']);
  });
});

describe('sorting', () => {
  it('goes from ascending to descending to none', () => {
    const ascending = toggleSort([], 'title', false);
    const descending = toggleSort(ascending, 'title', false);

    expect(ascending).toEqual([{ column: 'title', direction: 'asc' }]);
    expect(descending).toEqual([{ column: 'title', direction: 'desc' }]);
    expect(toggleSort(descending, 'title', false)).toEqual([]);
  });

  it('adds and removes keys without moving the others', () => {
    const two = toggleSort(toggleSort([], 'done', false), 'title', true);
    const reversed = toggleSort(two, 'done', true);

    expect(reversed).toEqual([
      { column: 'done', direction: 'desc' },
      { column: 'title', direction: 'asc' },
    ]);
    expect(toggleSort(reversed, 'done', true)).toEqual([{ column: 'title', direction: 'asc' }]);
  });

  it('ends with the primary key columns that are not sorted by', () => {
    expect(stableOrder([{ column: 'id', direction: 'desc' }], ['shop', 'id'])).toEqual([
      { column: 'id', direction: 'desc' },
      { column: 'shop', direction: 'asc' },
    ]);
  });

  it('leaves out the columns the rest service cannot sort by', () => {
    expect(canSortBy(column('title'))).toBe(true);
    expect(canSortBy(column('a.b'))).toBe(false);
    expect(canSortBy(column('raw', 'json'))).toBe(false);
  });
});

describe('selectList', () => {
  it('reads documents and unusual types as text, so that no digit is lost', () => {
    expect(selectList([column('id', 'bigint'), column('meta', 'jsonb'), column('t', 'mood')])).toBe(
      'id,meta::text,t::text',
    );
  });

  it('asks for every column when nothing needs it, or when a name cannot be listed', () => {
    expect(selectList([column('id', 'bigint')])).toBeUndefined();
    expect(selectList([column('a,b'), column('meta', 'jsonb')])).toBeUndefined();
  });
});

describe('the address', () => {
  it('reads back what it wrote, separators in names and values included', () => {
    const query: RowQuery = {
      filters: [
        { column: 'email', operator: 'ilike', value: '*@acme.com' },
        { column: 'a:b,c.d%', operator: 'eq', value: 'x:y&z=%41 +#' },
        { column: 'done', operator: 'is', value: 'null' },
      ],
      order: [
        { column: 'created_at', direction: 'desc' },
        { column: 'a:b,c.d%', direction: 'asc' },
      ],
      pageSize: 100,
      page: 3,
    };

    expect(parseRowQuery(writeRowQuery(query))).toEqual(query);
  });

  it('is readable', () => {
    expect(
      writeRowQuery({
        ...defaultRowQuery,
        filters: [{ column: 'email', operator: 'ilike', value: '*@acme.com' }],
        order: [{ column: 'created_at', direction: 'desc' }],
      }),
    ).toBe('filter=email:ilike:*@acme.com&order=created_at.desc');
    expect(writeRowQuery(defaultRowQuery)).toBe('');
  });

  it('leaves out what it cannot read', () => {
    expect(
      parseRowQuery('filter=email&filter=id:drop:1&filter=%25E0:eq:1&order=id.up,&rows=7&page=-1'),
    ).toEqual(defaultRowQuery);
  });
});
