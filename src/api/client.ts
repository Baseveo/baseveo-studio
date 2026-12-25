/**
 * HTTP client for the gateway of one Baseveo project. Studio calls the meta service for the
 * catalog and SQL, the rest service for rows, the auth admin API for users and the storage
 * service for files, always as service_role: the transport given by the host carries the
 * credentials.
 * @module
 */
import { z } from 'zod';

import {
  bucketSchema,
  errorBodySchema,
  objectPageSchema,
  policiesResponseSchema,
  queryResponseSchema,
  rowsSchema,
  schemasResponseSchema,
  storedObjectSchema,
  tablesResponseSchema,
  userSchema,
  usersResponseSchema,
  type Bucket,
  type ObjectPage,
  type Policy,
  type QueryResult,
  type Row,
  type StoredObject,
  type Table,
  type User,
  type UsersPage,
} from './schemas';
import type { Statement } from '../database/sql';
import { filterParameter, type RowFilter, type SortKey } from '../tables/rowQuery';
import { createFunctionsApi, type FunctionsApi } from './functions';
import { createSavedScriptsApi, type SavedScriptsApi } from './savedScripts';
import type { Transport } from './transport';

/** An error answered by the gateway or a service, or a body Studio could not understand. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: string | undefined;
  readonly hint: string | undefined;
  /** 1-based character of the SQL script where Postgres found the error. */
  readonly position: number | undefined;
  /** The precise case, such as `function_does_not_start`. */
  readonly reason: string | undefined;
  /** Index of the statement that failed, in a batch; a check at the end of it has none. */
  readonly statement: number | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    details: {
      detail?: string;
      hint?: string;
      position?: number;
      reason?: string;
      statement?: number;
    } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = details.detail;
    this.hint = details.hint;
    this.position = details.position;
    this.reason = details.reason;
    this.statement = details.statement;
  }
}

/** Which rows of a table to read. */
export interface RowPage {
  readonly limit: number;
  readonly offset: number;
  readonly filters: readonly RowFilter[];
  /** Sort keys, the primary key last, so pages stay stable. */
  readonly order: readonly SortKey[];
  /** The rest service's select list; every column as it is when undefined. */
  readonly select?: string | undefined;
  /**
   * How to count the rows the filters keep: an estimate is quick on a large table. They are not
   * counted when undefined.
   */
  readonly count?: 'estimated' | 'exact';
}

/** Rows read, and how many the filters keep in all; null when the service did not say. */
export interface RowsRead {
  readonly rows: Row[];
  readonly total: number | null;
}

/** Options of a page of users. */
export interface UserSearch {
  /** 1-based page number. */
  readonly page: number;
  readonly perPage: number;
  /** Keeps the users whose email holds this text; empty keeps all. */
  readonly email: string;
}

/** What the storage service sorts files by. */
export type ObjectSort = 'name' | 'size' | 'created_at' | 'updated_at';

/** An order of files; those with the same size or date go by name, in the same direction. */
export interface ObjectOrder {
  readonly sort: ObjectSort;
  readonly direction: 'asc' | 'desc';
}

/** Options of a page of files in a bucket. */
export interface ObjectSearch extends ObjectOrder {
  /** Keeps the files whose name starts with this text. */
  readonly prefix: string;
  /** Keeps the files whose name holds this text after the prefix, whatever its case. */
  readonly search: string;
  readonly limit: number;
  /** The `next_after` of the previous page of the same list; null for the first page. */
  readonly after: string | null;
}

/** Calls Studio needs, bound to one project. */
export interface ApiClient {
  listSchemas(): Promise<string[]>;
  listTables(schema: string): Promise<Table[]>;
  listPolicies(schema: string): Promise<Policy[]>;
  /** Runs script; aborting signal closes the request, which makes Postgres stop the script. */
  runQuery(script: string, signal?: AbortSignal): Promise<QueryResult[]>;
  /**
   * Runs statements in one transaction, as the database owner: the first that fails cancels them
   * all, and the error says which.
   */
  runStatements(statements: readonly Statement[]): Promise<QueryResult[]>;
  readRows(table: string, page: RowPage, signal?: AbortSignal): Promise<RowsRead>;
  listUsers(search: UserSearch): Promise<UsersPage>;
  createUser(email: string, password: string): Promise<User>;
  deleteUser(id: string): Promise<void>;
  listBuckets(): Promise<Bucket[]>;
  createBucket(id: string, settings: BucketSettings): Promise<Bucket>;
  /** Replaces the bucket's visibility and limits; a null limit removes it. */
  updateBucket(id: string, settings: BucketSettings): Promise<Bucket>;
  deleteBucket(id: string): Promise<void>;
  listObjects(bucket: string, search: ObjectSearch, signal?: AbortSignal): Promise<ObjectPage>;
  /** Uploads a file; an existing file of the same name is not replaced. */
  uploadObject(bucket: string, name: string, file: Blob): Promise<StoredObject>;
  downloadObject(bucket: string, name: string): Promise<Blob>;
  deleteObject(bucket: string, name: string): Promise<void>;
  /** Edge functions: see functions.ts. */
  readonly functions: FunctionsApi;
  /** The SQL scripts saved in the project: see savedScripts.ts. */
  readonly savedScripts: SavedScriptsApi;
}

/** A bucket's visibility and limits, as Studio sends them. */
export interface BucketSettings {
  readonly public: boolean;
  /** Largest file in bytes, or null for the storage service's own limit. */
  readonly fileSizeLimit: number | null;
  /** Accepted media types (image/png, image/*), or null for any. */
  readonly allowedMimeTypes: readonly string[] | null;
}

/** The storage service's fields of a bucket's settings. */
function bucketBody(settings: BucketSettings) {
  return {
    public: settings.public,
    file_size_limit: settings.fileSizeLimit,
    allowed_mime_types: settings.allowedMimeTypes,
  };
}

/** What a request sends: JSON, or file contents as they are. */
type Payload = { readonly json: unknown } | { readonly file: Blob };

/** What a request may add. */
export interface SendOptions {
  readonly payload?: Payload | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly headers?: Readonly<Record<string, string>>;
}

/** Creates a client that sends its requests through transport. */
export function createApiClient(transport: Transport): ApiClient {
  const baseURL = transport.baseURL.replace(/\/+$/, '');
  const fetchFunction = transport.fetch ?? fetch;

  /** Sends a request and returns the response, whatever its status. */
  async function exchange(
    method: string,
    path: string,
    { payload, signal, headers: added }: SendOptions = {},
  ): Promise<Response> {
    const headers: Record<string, string> = { ...added, ...transport.headers() };
    let body: string | Blob | null = null;
    if (payload !== undefined && 'json' in payload) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(payload.json);
    } else if (payload !== undefined) {
      headers['Content-Type'] =
        payload.file.type === '' ? 'application/octet-stream' : payload.file.type;
      body = payload.file;
    }

    try {
      return await fetchFunction(`${baseURL}${path}`, {
        method,
        headers,
        body,
        ...(transport.credentials === undefined ? {} : { credentials: transport.credentials }),
        ...(signal === undefined ? {} : { signal }),
      });
    } catch {
      if (signal?.aborted === true) {
        throw new ApiError(0, 'cancelled', 'Cancelled.');
      }
      throw new ApiError(0, 'network_error', `Cannot reach ${baseURL}.`);
    }
  }

  /** Sends a request and returns the response when it succeeded; throws an ApiError otherwise. */
  async function send(method: string, path: string, options?: SendOptions): Promise<Response> {
    const response = await exchange(method, path, options);
    if (response.ok) {
      return response;
    }

    const payloadBody: unknown = await response.json().catch(() => undefined);
    const errorBody = errorBodySchema.safeParse(payloadBody);
    if (errorBody.success) {
      const { error, message, ...details } = errorBody.data;
      throw new ApiError(response.status, error, message, details);
    }
    throw new ApiError(
      response.status,
      'unexpected_response',
      `Unexpected HTTP ${String(response.status)} response.`,
    );
  }

  /** Sends a request and checks its JSON answer against schema. */
  async function call<Schema extends z.ZodType>(
    method: string,
    path: string,
    schema: Schema,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<z.infer<Schema>> {
    const response = await send(method, path, {
      payload: body === undefined ? undefined : { json: body },
      signal,
    });
    return parseAnswer(response, schema);
  }

  const tablePath = (table: string) => `/rest/v1/${encodeURIComponent(table)}`;
  const objectPath = (bucket: string, name: string) =>
    `/storage/v1/object/${encodeURIComponent(bucket)}/${encodeObjectName(name)}`;

  return {
    async listSchemas() {
      const body = await call('GET', '/meta/v1/schemas', schemasResponseSchema);
      return body.schemas;
    },
    async listPolicies(schema) {
      const body = await call(
        'GET',
        `/meta/v1/schemas/${encodeURIComponent(schema)}/policies`,
        policiesResponseSchema,
      );
      return body.policies;
    },
    async listTables(schema) {
      const body = await call(
        'GET',
        `/meta/v1/schemas/${encodeURIComponent(schema)}/tables`,
        tablesResponseSchema,
      );
      return body.tables;
    },
    async runQuery(script, signal) {
      const body = await call(
        'POST',
        '/meta/v1/query',
        queryResponseSchema,
        { query: script },
        signal,
      );
      return body.results;
    },
    async runStatements(statements) {
      const body = await call('POST', '/meta/v1/query', queryResponseSchema, { statements });
      return body.results;
    },
    async readRows(table, page, signal) {
      const parameters = new URLSearchParams({
        limit: String(page.limit),
        offset: String(page.offset),
      });
      if (page.select !== undefined) {
        parameters.set('select', page.select);
      }
      if (page.order.length > 0) {
        parameters.set(
          'order',
          page.order.map((key) => `${key.column}.${key.direction}`).join(','),
        );
      }
      for (const filter of page.filters) {
        parameters.append(...filterParameter(filter));
      }
      const response = await send('GET', `${tablePath(table)}?${parameters.toString()}`, {
        signal,
        ...(page.count === undefined ? {} : { headers: { Prefer: `count=${page.count}` } }),
      });
      return {
        rows: await parseAnswer(response, rowsSchema),
        total: totalOf(response.headers.get('Content-Range')),
      };
    },
    listUsers(search) {
      const parameters = new URLSearchParams({
        page: String(search.page),
        per_page: String(search.perPage),
      });
      if (search.email !== '') {
        parameters.set('email', search.email);
      }
      return call('GET', `/auth/v1/admin/users?${parameters.toString()}`, usersResponseSchema);
    },
    createUser(email, password) {
      return call('POST', '/auth/v1/admin/users', userSchema, { email, password });
    },
    async deleteUser(id) {
      await send('DELETE', `/auth/v1/admin/users/${encodeURIComponent(id)}`);
    },
    listBuckets() {
      return call('GET', '/storage/v1/bucket', z.array(bucketSchema));
    },
    createBucket(id, settings) {
      return call('POST', '/storage/v1/bucket', bucketSchema, { id, ...bucketBody(settings) });
    },
    updateBucket(id, settings) {
      return call(
        'PUT',
        `/storage/v1/bucket/${encodeURIComponent(id)}`,
        bucketSchema,
        bucketBody(settings),
      );
    },
    async deleteBucket(id) {
      await send('DELETE', `/storage/v1/bucket/${encodeURIComponent(id)}`);
    },
    listObjects(bucket, search, signal) {
      const parameters = new URLSearchParams({
        sort: search.sort,
        order: search.direction,
        limit: String(search.limit),
      });
      if (search.prefix !== '') {
        parameters.set('prefix', search.prefix);
      }
      if (search.search !== '') {
        parameters.set('search', search.search);
      }
      if (search.after !== null) {
        parameters.set('after', search.after);
      }
      return call(
        'GET',
        `/storage/v1/list/${encodeURIComponent(bucket)}?${parameters.toString()}`,
        objectPageSchema,
        undefined,
        signal,
      );
    },
    async uploadObject(bucket, name, file) {
      return parseAnswer(
        await send('POST', objectPath(bucket, name), { payload: { file } }),
        storedObjectSchema,
      );
    },
    async downloadObject(bucket, name) {
      const response = await send('GET', objectPath(bucket, name));
      return response.blob();
    },
    async deleteObject(bucket, name) {
      await send('DELETE', objectPath(bucket, name));
    },
    functions: createFunctionsApi(send, exchange),
    savedScripts: createSavedScriptsApi(send),
  };
}

/** Checks the JSON body of a successful response against schema. */
export async function parseAnswer<Schema extends z.ZodType>(
  response: Response,
  schema: Schema,
): Promise<z.infer<Schema>> {
  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError(response.status, 'unexpected_response', 'Unexpected server response.');
  }
  return parsed.data;
}

/** The total at the end of a Content-Range such as "0-49/134"; null without one. */
function totalOf(contentRange: string | null): number | null {
  const total = /\/(\d+)$/.exec(contentRange ?? '')?.[1];
  return total === undefined ? null : Number(total);
}

/** Escapes each part of a file name but keeps its slashes, which the storage path expects. */
function encodeObjectName(name: string): string {
  return name.split('/').map(encodeURIComponent).join('/');
}

/** Text to show the user for an error thrown by an ApiClient call. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return [error.message, error.detail, error.hint].filter(Boolean).join(' ');
  }
  return 'Unexpected error.';
}

/** Failures of the meta service after which it is certain that nothing was saved. */
const cancelledCodes: ReadonlySet<string> = new Set([
  'statement_timeout',
  'query_timeout',
  'too_many_queries',
]);

/**
 * Whether error leaves unknown what became of runStatements: the answer was lost on the way, and
 * the database may have done the work.
 */
export function outcomeUnknown(error: unknown): boolean {
  return !(
    error instanceof ApiError &&
    ((error.status >= 400 && error.status < 500) || cancelledCodes.has(error.code))
  );
}
