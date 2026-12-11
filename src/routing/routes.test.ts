import { parseRoute, routePath } from './routes';

describe('parseRoute', () => {
  it('opens the table editor on an empty path', () => {
    expect(parseRoute('/')).toEqual({ screen: 'tables', schema: null, table: null });
  });

  it('reads the schema and table of a table address, escapes included', () => {
    expect(parseRoute('/tables/public/my%20notes')).toEqual({
      screen: 'tables',
      schema: 'public',
      table: 'my notes',
    });
  });

  it('reads each screen without a selection', () => {
    expect(
      ['/sql', '/schema', '/users', '/policies', '/files'].map((path) => parseRoute(path).screen),
    ).toEqual(['sql', 'schema', 'users', 'policies', 'files']);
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
    const route = { screen: 'tables', schema: 'public', table: 'a/b c' } as const;

    expect(parseRoute(routePath(route))).toEqual(route);
  });
});
