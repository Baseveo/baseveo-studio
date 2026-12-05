import { fakeFetch } from '../test-support/fakeFetch';
import { ApiError, createApiClient } from './client';

const connection = { url: 'http://127.0.0.1:54400/', serviceKey: 'service-key', schema: 'public' };

describe('createApiClient', () => {
  it('sends the service key as API key and bearer, so the call stays service_role', async () => {
    const fake = fakeFetch({ 'GET /meta/v1/schemas/public/tables': { body: { tables: [] } } });

    await createApiClient(connection, fake.fetch).listTables('public');

    expect(fake.calls[0]?.headers).toMatchObject({
      apikey: 'service-key',
      Authorization: 'Bearer service-key',
    });
  });

  it('targets a row by its primary key when updating', async () => {
    const fake = fakeFetch({ 'PATCH /rest/v1/todos': { body: [] } });

    await createApiClient(connection, fake.fetch).updateRow('todos', { id: 4 }, { done: 'true' });

    const call = fake.calls[0];
    expect(call?.url.searchParams.get('id')).toBe('eq.4');
    expect(call?.body).toEqual({ done: 'true' });
  });

  it('reads a page of rows in primary key order', async () => {
    const fake = fakeFetch({ 'GET /rest/v1/todos': { body: [] } });

    await createApiClient(connection, fake.fetch).readRows('todos', {
      limit: 50,
      offset: 100,
      orderBy: ['shop', 'id'],
    });

    const parameters = fake.calls[0]?.url.searchParams;
    expect(parameters?.get('limit')).toBe('50');
    expect(parameters?.get('offset')).toBe('100');
    expect(parameters?.get('order')).toBe('shop,id');
  });

  it('turns an error body into an ApiError with its Postgres details', async () => {
    const fake = fakeFetch({
      'POST /meta/v1/query': {
        status: 400,
        body: { error: 'query_failed', message: 'syntax error', hint: 'check it', position: 3 },
      },
    });

    const failure = createApiClient(connection, fake.fetch).runQuery('SELEC 1');

    await expect(failure).rejects.toMatchObject({
      status: 400,
      code: 'query_failed',
      hint: 'check it',
      position: 3,
    });
  });

  it('refuses a body that does not match the expected shape', async () => {
    const fake = fakeFetch({ 'GET /meta/v1/schemas/public/tables': { body: { tables: 'nope' } } });

    const failure = createApiClient(connection, fake.fetch).listTables('public');

    await expect(failure).rejects.toMatchObject({ code: 'unexpected_response' });
  });

  it('reports an unreachable gateway', async () => {
    const unreachable = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;

    const failure = createApiClient(connection, unreachable).listTables('public');

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ code: 'network_error' });
  });
});

describe('user and file calls', () => {
  it('asks the auth admin API for a page of users matching an email', async () => {
    const fake = fakeFetch({ 'GET /auth/v1/admin/users': { body: { users: [], total: 0 } } });

    await createApiClient(connection, fake.fetch).listUsers({
      page: 2,
      perPage: 25,
      email: 'alice',
    });

    expect(Object.fromEntries(fake.calls[0]?.url.searchParams ?? [])).toEqual({
      page: '2',
      per_page: '25',
      email: 'alice',
    });
  });

  it('accepts the empty answer of a deletion', async () => {
    const fake = fakeFetch({ 'DELETE /auth/v1/admin/users/user-1': { status: 204 } });

    await expect(createApiClient(connection, fake.fetch).deleteUser('user-1')).resolves.toBe(
      undefined,
    );
  });

  it('uploads a file as it is, keeping the folders of its name', async () => {
    const stored = {
      bucket: 'avatars',
      name: 'team/a b.png',
      size: 3,
      content_type: 'image/png',
      created_at: '2026-12-05T10:00:00Z',
      updated_at: '2026-12-05T10:00:00Z',
    };
    const fake = fakeFetch({
      'POST /storage/v1/object/avatars/team/a%20b.png': { status: 201, body: stored },
    });
    const file = new Blob(['png'], { type: 'image/png' });

    const uploaded = await createApiClient(connection, fake.fetch).uploadObject(
      'avatars',
      'team/a b.png',
      file,
    );

    expect(uploaded).toEqual(stored);
    expect(fake.calls[0]?.headers['Content-Type']).toBe('image/png');
    expect(fake.calls[0]?.rawBody).toBe(file);
  });

  it('downloads the contents of a file', async () => {
    const fake = fakeFetch({ 'GET /storage/v1/object/avatars/notes.txt': { file: 'hello' } });

    const contents = await createApiClient(connection, fake.fetch).downloadObject(
      'avatars',
      'notes.txt',
    );

    expect(await contents.text()).toBe('hello');
  });

  it('reports a storage refusal with its code', async () => {
    const fake = fakeFetch({
      'DELETE /storage/v1/bucket/avatars': {
        status: 409,
        body: { error: 'bucket_not_empty', message: 'the bucket still holds files' },
      },
    });

    await expect(
      createApiClient(connection, fake.fetch).deleteBucket('avatars'),
    ).rejects.toMatchObject({ status: 409, code: 'bucket_not_empty' });
  });
});
