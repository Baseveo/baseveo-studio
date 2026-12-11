/**
 * How Studio's requests reach a project: given by the host that mounts Studio (decision 0032).
 * In both, the service_role key stays on a server: the image's own server adds it (decision
 * 0033), the cloud API adds it behind the console's session.
 * @module
 */

/** Where requests go and what credentials they carry. */
export interface Transport {
  /** Origin and path the gateway routes (/meta/v1, /rest/v1…) are appended to. */
  readonly baseURL: string;
  /** Headers that carry the credentials, added to every request. */
  readonly headers: () => Readonly<Record<string, string>>;
  /** Whether the browser sends cookies: "include" for a host that signs in with a session. */
  readonly credentials?: RequestCredentials;
  /** Replaced in tests. */
  readonly fetch?: typeof fetch;
}

/**
 * The transport of the self-hosted image: its own server, under /api/, which forwards to the
 * gateway with the key (decision 0033). The browser sends no credentials of its own.
 */
export function sameOriginTransport(
  origin: string,
  fetchFunction: typeof fetch = fetch,
): Transport {
  return { baseURL: `${origin}/api`, headers: () => ({}), fetch: fetchFunction };
}
