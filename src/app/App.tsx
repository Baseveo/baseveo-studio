import { useEffect, useMemo, useState } from 'react';

import { sameOriginTransport } from '../api/transport';
import { Studio } from '../studio/Studio';
import { useBrowserLocation } from './browserLocation';
import { readStudioConfig, type StudioConfig } from './studioConfig';
import { TopBar } from './TopBar';

interface AppProps {
  /** The origin the page is served at; the browser's in the image. */
  readonly origin?: string;
  /** Replaced in tests. */
  readonly fetchFunction?: typeof fetch;
}

/**
 * The self-hosted image: the project screens of Studio, calling the image's own server, which
 * holds the service_role key (decision 0033). Nothing to sign in to: locally Studio is only on
 * the loopback, on a server the proxy in front asks for the dashboard password. The cloud
 * console is the other host (decision 0032).
 */
export function App({ origin = window.location.origin, fetchFunction = fetch }: AppProps) {
  const [config, setConfig] = useState<StudioConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const location = useBrowserLocation('/');
  const transport = useMemo(
    () => sameOriginTransport(origin, fetchFunction),
    [origin, fetchFunction],
  );

  useEffect(() => {
    let current = true;
    readStudioConfig(origin, fetchFunction).then(
      (read) => {
        if (current) {
          setConfig(read);
        }
      },
      (caught: unknown) => {
        if (current) {
          setError(caught instanceof Error ? caught.message : 'Unexpected error.');
        }
      },
    );
    return () => {
      current = false;
    };
  }, [origin, fetchFunction]);

  if (config === null) {
    return (
      <main className="baseveo-studio studio-centered">
        {error === null ? <p>Loading Studio…</p> : <p role="alert">{error}</p>}
      </main>
    );
  }
  return (
    <Studio
      transport={transport}
      schema={config.schema}
      location={location}
      topBar={<TopBar schema={config.schema} />}
    />
  );
}
