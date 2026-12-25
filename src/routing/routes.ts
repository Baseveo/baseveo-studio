/**
 * The screens of Studio and their paths, relative to the base path the host gives:
 * /tables/public/todos in the image, /project/<id>/tables/public/todos in the cloud.
 * @module
 */

/** A screen of Studio, with what its path selects. */
export type Route =
  | {
      readonly screen: 'tables';
      readonly schema: string | null;
      readonly table: string | null;
      /** The filters, sort and page of the table, as the address writes them, without "?". */
      readonly query: string;
    }
  | { readonly screen: 'sql' }
  | { readonly screen: 'schema' }
  | { readonly screen: 'users' }
  | { readonly screen: 'policies' }
  | { readonly screen: 'files' }
  | { readonly screen: 'functions'; readonly name: string | null }
  | { readonly screen: 'not-found' };

/** The screen an empty path opens. */
export const defaultRoute: Route = { screen: 'tables', schema: null, table: null, query: '' };

function splitOnce(text: string, separator: string): string[] {
  const index = text.indexOf(separator);
  return index === -1 ? [text] : [text.slice(0, index), text.slice(index + 1)];
}

/** Reads the route of location, a path and its query relative to Studio's base path. */
export function parseRoute(location: string): Route {
  const [path = '', query = ''] = splitOnce(location, '?');
  let segments: string[];
  try {
    segments = path
      .split('/')
      .filter((segment) => segment !== '')
      .map((segment) => decodeURIComponent(segment));
  } catch {
    // A malformed escape cannot name a table or a screen.
    return { screen: 'not-found' };
  }
  const [screen, ...rest] = segments;
  if (screen === undefined) {
    return defaultRoute;
  }
  if (screen === 'tables' && rest.length === 0) {
    return defaultRoute;
  }
  if (screen === 'tables' && rest.length === 2 && rest[0] !== undefined && rest[1] !== undefined) {
    return { screen: 'tables', schema: rest[0], table: rest[1], query };
  }
  if (screen === 'functions' && rest.length <= 1) {
    return { screen, name: rest[0] ?? null };
  }
  if (
    (screen === 'sql' ||
      screen === 'schema' ||
      screen === 'users' ||
      screen === 'policies' ||
      screen === 'files') &&
    rest.length === 0
  ) {
    return { screen };
  }
  return { screen: 'not-found' };
}

/** The path of route, relative to Studio's base path. */
export function routePath(route: Route): string {
  switch (route.screen) {
    case 'tables':
      return route.schema === null || route.table === null
        ? '/tables'
        : `/tables/${encodeURIComponent(route.schema)}/${encodeURIComponent(route.table)}${
            route.query === '' ? '' : `?${route.query}`
          }`;
    case 'functions':
      return route.name === null ? '/functions' : `/functions/${encodeURIComponent(route.name)}`;
    case 'not-found':
      return '/';
    default:
      return `/${route.screen}`;
  }
}
