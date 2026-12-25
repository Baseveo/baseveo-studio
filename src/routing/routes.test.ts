import { parseRoute, routePath } from './routes';

describe('parseRoute', () => {
  it('opens the table editor on an empty path', () => {
    expect(parseRoute('/')).toEqual({ screen: 'tables', schema: null, table: null, query: '' });
  });

  it('reads the schema and table of a table address, escapes included', () => {
    expect(parseRoute('/tables/public/my%20notes')).toEqual({
      screen: 'tables',
      schema: 'public',
      table: 'my notes',
      query: '',
    });
  });

  it('reads each screen without a selection', () => {
    expect(
      ['/sql', '/schema', '/users', '/policies', '/files'].map((path) => parseRoute(path).screen),
    ).toEqual(['sql', 'schema', 'users', 'policies', 'files']);
  });

  it('reads the function that is selected, or none', () => {
    expect(parseRoute('/functions')).toEqual({ screen: 'functions', name: null });
    expect(parseRoute('/functions/send-email')).toEqual({
      screen: 'functions',
      name: 'send-email',
    });
    expect(parseRoute('/functions/a/b').screen).toBe('not-found');
    expect(routePath({ screen: 'functions', name: 'send-email' })).toBe('/functions/send-email');
  });

  it('treats an unknown or malformed address as not found', () => {
    expect(
      ['/billing', '/tables/public', '/sql/extra', '/tables/%E0/x'].map(
        (path) => parseRoute(path).screen,
      ),
    ).toEqual(['not-found', 'not-found', 'not-found', 'not-found']);
  });
});

describe('routePath', () => {
  it('escapes the table name so that the address reads back the same', () => {
    const route = { screen: 'tables', schema: 'public', table: 'a/b c', query: '' } as const;

    expect(parseRoute(routePath(route))).toEqual(route);
  });

  it('keeps the filters and sort of a table, whatever they hold', () => {
    const route = {
      screen: 'tables',
      schema: 'public',
      table: 'todos',
      query: 'filter=url:like:*?a=/b*&page=2',
    } as const;

    expect(parseRoute(routePath(route))).toEqual(route);
  });
});
