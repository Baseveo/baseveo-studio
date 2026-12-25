import { absolutePath, relativePath } from './location';

describe('relativePath', () => {
  it('keeps the whole path under the root base path', () => {
    expect(relativePath('/', '/tables/public/todos')).toBe('/tables/public/todos');
  });

  it('removes a project base path, as the cloud console mounts Studio', () => {
    expect(relativePath('/project/abc', '/project/abc/sql')).toBe('/sql');
    expect(relativePath('/project/abc/', '/project/abc')).toBe('/');
    expect(relativePath('/project/abc', '/project/abc?page=2')).toBe('/?page=2');
  });

  it('refuses a path outside the base path, even one sharing its start', () => {
    expect(relativePath('/project/abc', '/project/abcd/sql')).toBeNull();
  });
});

describe('absolutePath', () => {
  it('puts a relative path under the base path', () => {
    expect(absolutePath('/project/abc/', '/users')).toBe('/project/abc/users');
    expect(absolutePath('/', '/users')).toBe('/users');
  });
});
