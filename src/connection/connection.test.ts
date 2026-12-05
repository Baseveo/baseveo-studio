import { clearConnection, loadConnection, saveConnection } from './connection';

describe('connection storage', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('gives back the saved connection', () => {
    const connection = { url: 'http://127.0.0.1:54400', serviceKey: 'key', schema: 'public' };

    saveConnection(sessionStorage, connection);

    expect(loadConnection(sessionStorage)).toEqual(connection);
  });

  it('forgets the connection on clear', () => {
    saveConnection(sessionStorage, {
      url: 'http://127.0.0.1:54400',
      serviceKey: 'key',
      schema: 'public',
    });

    clearConnection(sessionStorage);

    expect(loadConnection(sessionStorage)).toBeNull();
  });

  it('ignores a saved value that is not a connection', () => {
    sessionStorage.setItem('baseveo-studio.connection', '{"url":"ftp://x"}');

    expect(loadConnection(sessionStorage)).toBeNull();
  });

  it('ignores a saved value that is not JSON', () => {
    sessionStorage.setItem('baseveo-studio.connection', 'not json');

    expect(loadConnection(sessionStorage)).toBeNull();
  });
});
