/**
 * Where Studio is in the host's URL. The host owns the URL: the image uses the browser's
 * history, the cloud console its own router. Studio only reads a path and asks to go elsewhere.
 * @module
 */

/** The current path, relative to Studio's base path, and how to move. */
export interface StudioLocation {
  /**
   * Path relative to the base path, starting with /, with its query: "/tables/public/todos?page=2".
   * A host that leaves the query out loses the filters and the sort of the table editor.
   */
  readonly path: string;
  /** The href of a path, for real links that open in a new tab. */
  readonly href: (path: string) => string;
  /** Goes to a path. */
  readonly navigate: (path: string) => void;
}

/**
 * Removes basePath from the start of pathname, which may end with a query, or returns null if
 * pathname is outside it.
 */
export function relativePath(basePath: string, pathname: string): string | null {
  const base = basePath.replace(/\/+$/, '');
  if (base === '') {
    return pathname === '' ? '/' : pathname;
  }
  if (pathname === base) {
    return '/';
  }
  if (pathname.startsWith(`${base}?`)) {
    return `/${pathname.slice(base.length)}`;
  }
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : null;
}

/** Joins basePath and a relative path. */
export function absolutePath(basePath: string, path: string): string {
  const base = basePath.replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
