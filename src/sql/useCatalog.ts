import { useCallback, useEffect, useRef, useState } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { Catalog } from './completion';

/** The names the SQL editor completes, and why some may be missing. */
export interface CatalogReading {
  readonly catalog: Catalog;
  readonly error: string | null;
  /** Reads the names again, after a script that changed them. */
  readonly refresh: () => void;
}

/** Reads the tables of every schema when the editor opens. */
export function useCatalog(client: ApiClient): CatalogReading {
  const [catalog, setCatalog] = useState<Catalog>({});
  const [error, setError] = useState<string | null>(null);
  const reading = useRef(0);

  const refresh = useCallback(() => {
    reading.current += 1;
    const current = reading.current;
    const read = async () => {
      const schemas = await client.listSchemas();
      return Promise.all(
        schemas.map(async (schema) => [schema, await client.listTables(schema)] as const),
      );
    };
    read().then(
      (entries) => {
        // The answer of an earlier reading, or of a screen that is left, is dropped.
        if (reading.current === current) {
          setCatalog(Object.fromEntries(entries));
          setError(null);
        }
      },
      (caught: unknown) => {
        if (reading.current === current) {
          setError(errorMessage(caught));
        }
      },
    );
  }, [client]);

  useEffect(() => {
    refresh();
    return () => {
      reading.current += 1;
    };
  }, [refresh]);

  return { catalog, error, refresh };
}
