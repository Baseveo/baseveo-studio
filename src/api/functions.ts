/**
 * Calls of the edge functions' administration, under /functions/v1/admin, and of the functions
 * themselves, to try them. The contract is functions.md in Baseveo/baseveo-functions.
 * @module
 */
import { z } from 'zod';

import { ApiError, parseAnswer, type SendOptions } from './client';

/** The settings of a version: the contract may add some, which Studio keeps. */
const settingsSchema = z.looseObject({
  access: z.string(),
  schedules: z
    .array(
      z.object({
        cron: z.string(),
        timezone: z.string().optional(),
        path: z.string().optional(),
      }),
    )
    .nullish(),
});

const functionSchema = z.object({
  name: z.string(),
  /** Null for a function that only has secrets yet. */
  active_version: z.number().nullable(),
  enabled: z.boolean(),
  settings: settingsSchema.nullable(),
  updated_at: z.string(),
});

const versionSchema = z.object({
  version: z.number(),
  digest: z.string(),
  size: z.number(),
  settings: settingsSchema,
  created_at: z.string(),
});

const sourceSchema = z.object({
  /** Texts by path under baseveo/functions, such as hello/index.ts. */
  sources: z.record(z.string(), z.string()).nullish(),
  /** Files in base64 by path under the function's assets/. */
  assets: z.record(z.string(), z.string()).nullish(),
  settings: settingsSchema,
});

const secretSchema = z.object({
  name: z.string(),
  fingerprint: z.string(),
  updated_at: z.string(),
});

const executionSchema = z.object({
  id: z.string(),
  function: z.string(),
  trigger: z.string(),
  status: z.string(),
  version: z.number().nullable(),
  error: z.string().nullable(),
  response_status: z.number().nullable(),
  user_id: z.string().nullable(),
  request_id: z.string().nullable(),
  cold: z.boolean().nullable(),
  waited_ms: z.number().nullable(),
  duration_ms: z.number().nullable(),
  cpu_ms: z.number().nullable(),
  memory_bytes: z.number().nullable(),
  output: z.string().optional(),
  created_at: z.string(),
});

/** A function with its active version. */
export type EdgeFunction = z.infer<typeof functionSchema>;
/** One upload of a function. */
export type FunctionVersion = z.infer<typeof versionSchema>;
/** What was uploaded. */
export type FunctionSource = z.infer<typeof sourceSchema>;
/** What can be shown of a secret: never its value. */
export type FunctionSecret = z.infer<typeof secretSchema>;
/** One recorded call; its output only when it is read alone. */
export type Execution = z.infer<typeof executionSchema>;

/** What Studio uploads: a function that imports nothing, sent as it is written. */
export interface FunctionUpload {
  readonly settings: unknown;
  readonly bundle: string;
  readonly typescript: true;
  readonly sources: Readonly<Record<string, string>>;
  readonly assets: Readonly<Record<string, string>>;
}

/** Which records to list, the newest first. */
export interface ExecutionSearch {
  readonly function: string;
  readonly status: string;
  readonly limit: number;
  /** The last record of the page before. */
  readonly before?: string | undefined;
}

/** A call to try a function. */
export interface TryRequest {
  readonly method: string;
  /** What follows the name, query included. */
  readonly path: string;
  readonly body: string;
}

/** What a function answered, its body as text. */
export interface TryAnswer {
  readonly status: number;
  readonly requestId: string | null;
  readonly contentType: string | null;
  readonly body: string;
}

/** Calls of the functions screens. A version of 0 means that there is none. */
export interface FunctionsApi {
  list(): Promise<EdgeFunction[]>;
  get(name: string): Promise<EdgeFunction>;
  /** Uploads a version, only while `against` is the active one. Returns the new one. */
  deploy(name: string, upload: FunctionUpload, against: number): Promise<number>;
  activate(name: string, version: number, against: number): Promise<void>;
  setEnabled(name: string, enabled: boolean): Promise<void>;
  remove(name: string): Promise<void>;
  versions(name: string): Promise<FunctionVersion[]>;
  source(name: string, version: number): Promise<FunctionSource>;
  secrets(name: string): Promise<FunctionSecret[]>;
  /** Sets secrets, and removes those that are null. */
  changeSecrets(
    name: string,
    secrets: Readonly<Record<string, string | null>>,
  ): Promise<FunctionSecret[]>;
  executions(search: ExecutionSearch): Promise<Execution[]>;
  execution(id: string): Promise<Execution>;
  /** Calls a function and returns its answer, whatever its status. */
  call(name: string, request: TryRequest, signal: AbortSignal): Promise<TryAnswer>;
}

type Send = (method: string, path: string, options?: SendOptions) => Promise<Response>;

/** Creates the calls. send throws for an error status, exchange does not. */
export function createFunctionsApi(send: Send, exchange: Send): FunctionsApi {
  const root = '/functions/v1/admin';
  const functionPath = (name: string) => `${root}/functions/${encodeURIComponent(name)}`;
  const against = (version: number): Record<string, string> =>
    version === 0 ? { 'If-None-Match': '*' } : { 'If-Match': `"${String(version)}"` };

  return {
    async list() {
      const answer = await send('GET', `${root}/functions`);
      return (await parseAnswer(answer, z.object({ functions: z.array(functionSchema) })))
        .functions;
    },
    async get(name) {
      return parseAnswer(await send('GET', functionPath(name)), functionSchema);
    },
    async deploy(name, upload, version) {
      const answer = await send('PUT', functionPath(name), {
        payload: { json: upload },
        headers: against(version),
      });
      return (await parseAnswer(answer, z.object({ active_version: z.number() }))).active_version;
    },
    async activate(name, version, active) {
      await send('POST', `${functionPath(name)}/activate`, {
        payload: { json: { version } },
        headers: against(active),
      });
    },
    async setEnabled(name, enabled) {
      await send('POST', `${functionPath(name)}/${enabled ? 'enable' : 'disable'}`);
    },
    async remove(name) {
      await send('DELETE', functionPath(name));
    },
    async versions(name) {
      const answer = await send('GET', `${functionPath(name)}/versions`);
      return (await parseAnswer(answer, z.object({ versions: z.array(versionSchema) }))).versions;
    },
    async source(name, version) {
      return parseAnswer(
        await send('GET', `${functionPath(name)}/versions/${String(version)}/source`),
        sourceSchema,
      );
    },
    async secrets(name) {
      const answer = await send('GET', `${functionPath(name)}/secrets`);
      return (await parseAnswer(answer, z.object({ secrets: z.array(secretSchema) }))).secrets;
    },
    async changeSecrets(name, secrets) {
      const answer = await send('PATCH', `${functionPath(name)}/secrets`, {
        payload: { json: { secrets } },
      });
      return (await parseAnswer(answer, z.object({ secrets: z.array(secretSchema) }))).secrets;
    },
    async executions(search) {
      const query = new URLSearchParams({ function: search.function, limit: String(search.limit) });
      if (search.status !== '') {
        query.set('status', search.status);
      }
      if (search.before !== undefined) {
        query.set('before', search.before);
      }
      const answer = await send('GET', `${root}/executions?${query.toString()}`);
      return (await parseAnswer(answer, z.object({ executions: z.array(executionSchema) })))
        .executions;
    },
    async execution(id) {
      return parseAnswer(
        await send('GET', `${root}/executions/${encodeURIComponent(id)}`),
        executionSchema,
      );
    },
    async call(name, request, signal) {
      const path =
        request.path === '' || /^[/?]/.test(request.path) ? request.path : `/${request.path}`;
      const target = `/functions/v1/${encodeURIComponent(name)}`;
      // The browser resolves . and .. , which would lead to another route.
      const { pathname } = new URL(target + path, 'http://studio');
      if (pathname !== target && !pathname.startsWith(`${target}/`)) {
        throw new ApiError(0, 'invalid_path', 'The path leaves the function.');
      }
      const hasBody = request.method !== 'GET' && request.body !== '';
      const answer = await exchange(request.method, target + path, {
        ...(hasBody
          ? { payload: { file: new Blob([request.body], { type: typeOf(request.body) }) } }
          : {}),
        signal,
      });
      return {
        status: answer.status,
        requestId: answer.headers.get('X-Request-Id'),
        contentType: answer.headers.get('Content-Type'),
        body: await answer.text(),
      };
    },
  };
}

function typeOf(body: string): string {
  try {
    JSON.parse(body);
    return 'application/json';
  } catch {
    return 'text/plain;charset=UTF-8';
  }
}
