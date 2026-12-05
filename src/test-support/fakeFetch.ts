/**
 * A fetch stand-in for tests: it answers from a table of routes and records every call.
 * @module
 */

/** One answer of the fake gateway. */
export interface FakeResponse {
  readonly status?: number;
  readonly body: unknown;
}

/** A call the fake received. */
export interface RecordedCall {
  readonly method: string;
  readonly url: URL;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

/** A fake fetch and the calls it received. */
export interface FakeFetch {
  readonly fetch: typeof fetch;
  readonly calls: RecordedCall[];
}

/**
 * Builds a fake answering "METHOD /path" routes (query string ignored). A route given a list
 * answers its items in turn, then repeats the last one.
 */
export function fakeFetch(routes: Record<string, FakeResponse | FakeResponse[]>): FakeFetch {
  const calls: RecordedCall[] = [];
  const served = new Map<string, number>();

  const fetchFunction = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, url, headers, body });

    const route = `${method} ${url.pathname}`;
    const answers = routes[route];
    if (answers === undefined) {
      return Promise.resolve(
        Response.json({ error: 'not_found', message: route }, { status: 404 }),
      );
    }
    const list = Array.isArray(answers) ? answers : [answers];
    const index = served.get(route) ?? 0;
    served.set(route, index + 1);
    const answer = list[Math.min(index, list.length - 1)] ?? { body: null };
    return Promise.resolve(Response.json(answer.body, { status: answer.status ?? 200 }));
  };

  return { fetch: fetchFunction, calls };
}
