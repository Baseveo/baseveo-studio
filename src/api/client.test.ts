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
