/**
 * The API client of the screens' tests: the gateway routes, answered by a fake fetch. Which
 * host's transport carries them is the business of api/client.test.ts.
 * @module
 */
import { createApiClient, type ApiClient } from '../api/client';

/** A client whose gateway requests go to fetchFunction, without credentials. */
export function testClient(fetchFunction: typeof fetch): ApiClient {
  return createApiClient({
    baseURL: 'http://127.0.0.1:54402',
    headers: () => ({}),
    fetch: fetchFunction,
  });
}
