import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { ApiError, createApiClient, outcomeUnknown } from './client';
import { sameOriginTransport } from './transport';

/** The transport of the self-hosted image, answering through fetchFunction. */
function selfHosted(fetchFunction: typeof fetch) {
  return sameOriginTransport('http://127.0.0.1:54402', fetchFunction);
}

describe('createApiClient', () => {
  it('sends the image calls to its own server without credentials, as the server adds the key', async () => {
    const fake = fakeFetch({ 'GET /api/meta/v1/schemas/public/tables': { body: { tables: [] } } });

    await createApiClient(selfHosted(fake.fetch)).listTables('public');

    expect(fake.calls[0]?.url.href).toBe(
      'http://127.0.0.1:54402/api/meta/v1/schemas/public/tables',
    );
    expect(fake.calls[0]?.headers).toEqual({});
    expect(fake.calls[0]?.credentials).toBeUndefined();
  });

  it('runs statements with their values apart, and says which one failed', async () => {
    const fake = fakeFetch({
      'POST /meta/v1/query': {
        status: 400,
        body: { error: 'query_failed', message: 'duplicate key', code: '23505', statement: 1 },
      },
    });
    const statements = [
      { query: 'DELETE FROM "public"."todos" WHERE "id" = $1', params: ['4'] },
      { query: 'UPDATE "public"."todos" SET "done" = $1 WHERE "id" = $2', params: [null, '5'] },
    ];

    const failure: unknown = await testClient(fake.fetch)
      .runStatements(statements)
      .catch((caught: unknown) => caught);

    expect(fake.calls[0]?.body).toEqual({ statements });
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).statement).toBe(1);
  });

  it('tells a refused write from one whose answer was lost', () => {
    expect(outcomeUnknown(new ApiError(400, 'query_failed', 'x'))).toBe(false);
    expect(outcomeUnknown(new ApiError(503, 'query_timeout', 'x'))).toBe(false);
    expect(outcomeUnknown(new ApiError(504, 'gateway_timeout', 'x'))).toBe(true);
    expect(outcomeUnknown(new ApiError(0, 'network_error', 'x'))).toBe(true);
  });

  it('reads a page of the rows that filters keep, sorted, with their number', async () => {
    const fake = fakeFetch({
      'GET /rest/v1/todos': { body: [{ id: 1 }], headers: { 'Content-Range': '100-100/134' } },
    });

    const read = await testClient(fake.fetch).readRows('todos', {
      limit: 50,
      offset: 100,
      filters: [
        { column: 'id', operator: 'gt', value: '1' },
        { column: 'id', operator: 'lt', value: '9' },
      ],
      order: [
        { column: 'shop', direction: 'desc' },
        { column: 'id', direction: 'asc' },
      ],
      count: 'estimated',
    });

    const parameters = fake.calls[0]?.url.searchParams;
    expect(parameters?.get('limit')).toBe('50');
    expect(parameters?.get('offset')).toBe('100');
    expect(parameters?.get('order')).toBe('shop.desc,id.asc');
    expect(parameters?.getAll('id')).toEqual(['gt.1', 'lt.9']);
    expect(fake.calls[0]?.headers['Prefer']).toBe('count=estimated');
    expect(read).toEqual({ rows: [{ id: 1 }], total: 134 });
  });

  it('turns an error body into an ApiError with its Postgres details', async () => {
    const fake = fakeFetch({
      'POST /meta/v1/query': {
        status: 400,
        body: { error: 'query_failed', message: 'syntax error', hint: 'check it', position: 3 },
      },
    });

    const failure = testClient(fake.fetch).runQuery('SELEC 1');

    await expect(failure).rejects.toMatchObject({
      status: 400,
      code: 'query_failed',
      hint: 'check it',
      position: 3,
    });
  });

  it('refuses a body that does not match the expected shape', async () => {
    const fake = fakeFetch({ 'GET /meta/v1/schemas/public/tables': { body: { tables: 'nope' } } });

    const failure = testClient(fake.fetch).listTables('public');

    await expect(failure).rejects.toMatchObject({ code: 'unexpected_response' });
  });

  it('reports an unreachable gateway', async () => {
    const unreachable = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;

    const failure = createApiClient(selfHosted(unreachable)).listTables('public');

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ code: 'network_error' });
  });
});

describe('user and file calls', () => {
  it('asks the auth admin API for a page of users matching an email', async () => {
    const fake = fakeFetch({ 'GET /auth/v1/admin/users': { body: { users: [], total: 0 } } });

    await testClient(fake.fetch).listUsers({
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

    await expect(testClient(fake.fetch).deleteUser('user-1')).resolves.toBe(undefined);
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

    const uploaded = await testClient(fake.fetch).uploadObject('avatars', 'team/a b.png', file);

    expect(uploaded).toEqual(stored);
    expect(fake.calls[0]?.headers['Content-Type']).toBe('image/png');
    expect(fake.calls[0]?.rawBody).toBe(file);
  });

  it('downloads the contents of a file', async () => {
    const fake = fakeFetch({ 'GET /storage/v1/object/avatars/notes.txt': { file: 'hello' } });

    const contents = await testClient(fake.fetch).downloadObject('avatars', 'notes.txt');

    expect(await contents.text()).toBe('hello');
  });

  it('reports a storage refusal with its code', async () => {
    const fake = fakeFetch({
      'DELETE /storage/v1/bucket/avatars': {
        status: 409,
        body: { error: 'bucket_not_empty', message: 'the bucket still holds files' },
      },
    });

    await expect(testClient(fake.fetch).deleteBucket('avatars')).rejects.toMatchObject({
      status: 409,
      code: 'bucket_not_empty',
    });
  });

  it('sends a session host its own headers and cookies, under its base path', async () => {
    const fake = fakeFetch({
      'GET /api/projects/abc/meta/v1/schemas/public/tables': { body: { tables: [] } },
    });

    await createApiClient({
      baseURL: 'https://console.example.test/api/projects/abc',
      headers: () => ({ 'X-Requested-With': 'studio' }),
      credentials: 'include',
      fetch: fake.fetch,
    }).listTables('public');

    expect(fake.calls[0]?.headers).toEqual({ 'X-Requested-With': 'studio' });
    expect(fake.calls[0]?.credentials).toBe('include');
  });
});
