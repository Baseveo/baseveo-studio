import { useRef, useState } from 'react';

import { ApiError, errorMessage, type ApiClient } from '../api/client';
import type { QueryResult } from '../api/schemas';
import { readPlan, type Plan } from './planTree';

/** Why a script failed. */
export interface Failure {
  readonly message: string;
  /** Line and column of the error in the script, when Postgres gave a position. */
  readonly location: string | null;
}

/** The last run of a tab. */
export interface Run {
  readonly running: boolean;
  readonly results: readonly QueryResult[];
  readonly plan: Plan | null;
  readonly failure: Failure | null;
}

/** A part of a script, by the offsets of its ends. */
export interface Runnable {
  readonly script: string;
  readonly from: number;
  readonly to: number;
}

const idle: Run = { running: false, results: [], plan: null, failure: null };

/** The runs of the tabs; each tab runs one script at a time, whichever tab is shown. */
export interface Runs {
  readonly of: (tabId: string) => Run;
  /** Runs a part of a script, and resolves to its results, or null when it failed. */
  readonly start: (tabId: string, runnable: Runnable) => Promise<readonly QueryResult[] | null>;
  /** Shows the plan of a statement; with analyze, runs it too, and rolls back what it did. */
  readonly explain: (tabId: string, runnable: Runnable, analyze: boolean) => Promise<void>;
  readonly cancel: (tabId: string) => void;
}

/** Runs the scripts of the tabs through client. */
export function useRuns(client: ApiClient): Runs {
  const [runs, setRuns] = useState<Readonly<Record<string, Run>>>({});
  const inFlight = useRef(new Map<string, AbortController>());

  /** Runs runnable between before and after, and shows what read makes of the results. */
  async function perform(
    tabId: string,
    { script, from, to }: Runnable,
    [before, after]: readonly [string, string],
    read: (results: QueryResult[]) => Partial<Run>,
  ): Promise<readonly QueryResult[] | null> {
    if (inFlight.current.has(tabId)) {
      return null;
    }
    const controller = new AbortController();
    inFlight.current.set(tabId, controller);
    const show = (run: Partial<Run>) => {
      setRuns((current) => ({ ...current, [tabId]: { ...idle, ...run } }));
    };
    setRuns((current) => ({ ...current, [tabId]: { ...(current[tabId] ?? idle), running: true } }));
    try {
      const sent = `${before}${script.slice(from, to)}${after}`;
      const results = await client.runQuery(sent, controller.signal);
      show(read(results));
      return results;
    } catch (caught) {
      const position = caught instanceof ApiError ? caught.position : undefined;
      show({
        failure: controller.signal.aborted
          ? {
              message:
                'Cancelled. Postgres stopped the script and rolled back what it had not committed.',
              location: null,
            }
          : {
              message: errorMessage(caught),
              location:
                position === undefined ? null : locate(script, position - before.length, from),
            },
      });
      return null;
    } finally {
      inFlight.current.delete(tabId);
    }
  }

  return {
    of: (tabId) => runs[tabId] ?? idle,
    cancel: (tabId) => {
      inFlight.current.get(tabId)?.abort();
    },
    start: (tabId, runnable) => perform(tabId, runnable, ['', ''], (results) => ({ results })),
    explain: async (tabId, runnable, analyze) => {
      const around = analyze
        ? (['BEGIN; EXPLAIN (ANALYZE, FORMAT JSON) ', '\n; ROLLBACK;'] as const)
        : (['EXPLAIN (FORMAT JSON) ', ''] as const);
      await perform(tabId, runnable, around, (results) => {
        const plan = readPlan(results.find(({ rows }) => rows.length > 0)?.rows[0]?.[0] ?? '');
        return plan === null
          ? { failure: { message: 'Studio could not read this plan.', location: null } }
          : { plan };
      });
    },
  };
}

/**
 * "line 2, column 5" for a position given by Postgres, which counts characters from 1, in the
 * part of script that starts at from.
 */
export function locate(script: string, position: number, from = 0): string {
  const inPart = Array.from(script.slice(from)).slice(0, Math.max(0, position - 1));
  const before = (script.slice(0, from) + inPart.join('')).split('\n');
  const column = Array.from(before.at(-1) ?? '').length + 1;
  return `line ${String(before.length)}, column ${String(column)}`;
}
