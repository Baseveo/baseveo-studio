/**
 * Keeps the user on a table whose edits are not saved until they confirm that they leave it. The
 * host owns the address and may already have moved, with the browser's back button for instance:
 * the screen then stays on the table while the question is asked.
 * @module
 */
import { useCallback, useState } from 'react';

import type { StudioLocation } from '../routing/location';
import { parseRoute } from '../routing/routes';

/** The path to show, and the question to ask when leaving it would lose edits. */
export interface GuardedLocation {
  /** The path of the screen to show. */
  readonly path: string;
  /** The table whose edits would be lost; null when there is nothing to confirm. */
  readonly leaving: string | null;
  /** Counts the departures that dropped edits: a screen of another count starts anew. */
  readonly departures: number;
  readonly leave: () => void;
  readonly stay: () => void;
  /** Tells which table has edits that are not saved, or null when none has. */
  readonly setUnsaved: (table: string | null) => void;
}

function staysOn(path: string, table: string): boolean {
  const route = parseRoute(path);
  return route.screen === 'tables' && route.table === table;
}

/** Follows location, except away from a table that has unsaved edits. */
export function useGuardedLocation(location: StudioLocation): GuardedLocation {
  const [shown, setShown] = useState(location.path);
  const [unsaved, setUnsaved] = useState<string | null>(null);
  const [departures, setDepartures] = useState(0);
  const moved = location.path !== shown;
  const leaving = moved && unsaved !== null && !staysOn(location.path, unsaved) ? unsaved : null;
  if (moved && leaving === null) {
    setShown(location.path);
  }

  return {
    path: leaving === null ? location.path : shown,
    leaving,
    departures,
    leave: () => {
      setUnsaved(null);
      setDepartures(departures + 1);
      setShown(location.path);
    },
    stay: () => {
      location.navigate(shown);
    },
    setUnsaved: useCallback((table: string | null) => {
      setUnsaved(table);
    }, []),
  };
}
