/**
 * HTTP client for the gateway of one Baseveo project. Studio calls the meta service for the
 * catalog and SQL, and the rest service for rows, always with the service_role key.
 * @module
 */
import type { z } from 'zod';

import type { Connection } from '../connection/connection';
import {
  errorBodySchema,
  queryResponseSchema,
  rowsSchema,
  tablesResponseSchema,
  type QueryResult,
  type Row,
  type Table,
} from './schemas';

/** An error answered by the gateway or a service, or a body Studio could not understand. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: string | undefined;
  readonly hint: string | undefined;
  /** 1-based character of the SQL script where Postgres found the error. */
  readonly position: number | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    details: { detail?: string; hint?: string; position?: number } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = details.detail;
    this.hint = details.hint;
    this.position = details.position;
  }
}

/** Options of a page of rows. */
export interface RowPage {
  readonly limit: number;
  readonly offset: number;
  /** Columns to sort by, ascending, so pages stay stable. */
  readonly orderBy: readonly string[];
}

/** Values identifying one row: its primary key columns. */
export type RowKey = Readonly<Record<string, unknown>>;

/** Calls Studio needs, bound to one project. */
export interface ApiClient {
  listTables(schema: string): Promise<Table[]>;
  runQuery(script: string): Promise<QueryResult[]>;
  readRows(table: string, page: RowPage): Promise<Row[]>;
  insertRow(table: string, values: Row): Promise<Row[]>;
  updateRow(table: string, key: RowKey, values: Row): Promise<Row[]>;
  deleteRow(table: string, key: RowKey): Promise<Row[]>;
}

/** Creates a client for connection. fetchFunction is replaced in tests. */
export function createApiClient(
  connection: Connection,
  fetchFunction: typeof fetch = fetch,
): ApiClient {
  const baseURL = connection.url.replace(/\/+$/, '');

  async function call<Schema extends z.ZodType>(
    method: string,
    path: string,
    schema: Schema,
    body?: unknown,
  ): Promise<z.infer<Schema>> {
    const headers: Record<string, string> = {
      apikey: connection.serviceKey,
      // The gateway treats a bearer equal to the API key as "not signed in", so the call stays
      // service_role instead of becoming a user's.
      Authorization: `Bearer ${connection.serviceKey}`,
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    let response: Response;
    try {
      response = await fetchFunction(`${baseURL}${path}`, {
        method,
        headers,
        body: body === undefined ? null : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'network_error', `Impossible de joindre ${baseURL}.`);
    }

    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const errorBody = errorBodySchema.safeParse(payload);
      if (errorBody.success) {
        const { error, message, ...details } = errorBody.data;
        throw new ApiError(response.status, error, message, details);
      }
      throw new ApiError(
        response.status,
        'unexpected_response',
        `Réponse HTTP ${String(response.status)} inattendue.`,
      );
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiError(response.status, 'unexpected_response', 'Réponse du serveur inattendue.');
    }
    return parsed.data;
  }

  function keyFilters(key: RowKey): URLSearchParams {
    const parameters = new URLSearchParams();
    for (const [column, value] of Object.entries(key)) {
      parameters.set(column, value === null ? 'is.null' : `eq.${formatKeyValue(value)}`);
    }
    return parameters;
  }

  const tablePath = (table: string) => `/rest/v1/${encodeURIComponent(table)}`;

  return {
    async listTables(schema) {
      const body = await call(
        'GET',
        `/meta/v1/schemas/${encodeURIComponent(schema)}/tables`,
        tablesResponseSchema,
      );
      return body.tables;
    },
    async runQuery(script) {
      const body = await call('POST', '/meta/v1/query', queryResponseSchema, { query: script });
      return body.results;
    },
    readRows(table, page) {
      const parameters = new URLSearchParams({
        limit: String(page.limit),
        offset: String(page.offset),
      });
      if (page.orderBy.length > 0) {
        parameters.set('order', page.orderBy.join(','));
      }
      return call('GET', `${tablePath(table)}?${parameters.toString()}`, rowsSchema);
    },
    insertRow(table, values) {
      return call('POST', tablePath(table), rowsSchema, values);
    },
    updateRow(table, key, values) {
      return call('PATCH', `${tablePath(table)}?${keyFilters(key).toString()}`, rowsSchema, values);
    },
    deleteRow(table, key) {
      return call('DELETE', `${tablePath(table)}?${keyFilters(key).toString()}`, rowsSchema);
    },
  };
}

function formatKeyValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  return JSON.stringify(value);
}

/** Text to show the user for an error thrown by an ApiClient call. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return [error.message, error.detail, error.hint].filter(Boolean).join(' ');
  }
  return 'Erreur inattendue.';
}
