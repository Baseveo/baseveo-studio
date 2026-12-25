/**
 * Reads the files a bucket's list shows, one request at a time.
 * @module
 */
import { useCallback, useEffect, useState } from 'react';

import { errorMessage, type ApiClient, type ObjectOrder } from '../api/client';
import type { ObjectPage } from '../api/schemas';

/** Files per page of a bucket. */
export const filesPerPage = 100;

/** Which files the list shows, and in what order. */
export interface FileQuery extends ObjectOrder {
  /** The current folder, or the start of the names to keep. */
  readonly prefix: string;
  /** Text to find in the rest of the name. */
  readonly search: string;
  /** Where each page after the first one starts, up to the current page. */
  readonly starts: readonly string[];
}

/** Every file, by name. */
export const firstFiles: FileQuery = {
  prefix: '',
  search: '',
  sort: 'name',
  direction: 'asc',
  starts: [],
};

/** State of the list. */
export interface FilesState {
  /** The last page read: a refused request leaves it. Null until there is one. */
  readonly shown: ObjectPage | null;
  /** Where the page after the current one starts; null while it is not known or there is none. */
  readonly next: string | null;
  readonly error: string | null;
  readonly loading: boolean;
  /** Reads the current page again. */
  readonly reload: () => void;
}

/**
 * The files of bucket that query asks for. Only the last request counts: a new one, or leaving
 * the bucket, drops the answer of the one before, whether it succeeded or not.
 */
export function useFiles(client: ApiClient, bucket: string, query: FileQuery): FilesState {
  const [read, setRead] = useState<{ page: ObjectPage; query: FileQuery } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [readings, setReadings] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    const { prefix, search, sort, direction, starts } = query;
    setLoading(true);
    client
      .listObjects(
        bucket,
        { prefix, search, sort, direction, limit: filesPerPage, after: starts.at(-1) ?? null },
        request.signal,
      )
      .then(
        (page) => {
          if (!request.signal.aborted) {
            setRead({ page, query });
            setError(null);
            setLoading(false);
          }
        },
        (caught: unknown) => {
          if (!request.signal.aborted) {
            setError(errorMessage(caught));
            setLoading(false);
          }
        },
      );
    return () => {
      request.abort();
    };
  }, [client, bucket, query, readings]);

  const reload = useCallback(() => {
    setReadings((count) => count + 1);
  }, []);
  return {
    shown: read?.page ?? null,
    // The end of another list's page would be refused by the storage service.
    next: read?.query === query && !loading ? read.page.next_after : null,
    error,
    loading,
    reload,
  };
}
