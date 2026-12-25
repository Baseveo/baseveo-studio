import { useState } from 'react';

import type { HistoryEntry } from './scriptHistory';

interface HistoryListProps {
  readonly history: readonly HistoryEntry[];
  /** Why the history is not kept, when the browser refuses. */
  readonly error: string | null;
  readonly onOpen: (script: string) => void;
  readonly onClear: () => void;
}

/** The first line of a script, after the comments it starts with. */
export function firstLine(script: string): string {
  const lines = script.trim().split('\n');
  return lines.find((line) => !/^\s*(?:--|$)/.test(line)) ?? lines[0] ?? '';
}

/** The scripts that were run in this browser, latest first. */
export function HistoryList({ history, error, onOpen, onClear }: HistoryListProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <section aria-label="History">
      <h2>History</h2>
      <p className="muted">Kept in this browser only.</p>
      {error !== null && <p className="warning">{error}</p>}
      {history.length === 0 && <p className="muted">The scripts you run show here.</p>}
      <ul>
        {history.map((entry) => (
          <li key={entry.script}>
            <button
              type="button"
              title={entry.script}
              onClick={() => {
                onOpen(entry.script);
              }}
            >
              <code>{firstLine(entry.script)}</code>
              <small>{new Date(entry.ranAt).toLocaleString()}</small>
            </button>
          </li>
        ))}
      </ul>
      {history.length > 0 && !confirming && (
        <button
          type="button"
          onClick={() => {
            setConfirming(true);
          }}
        >
          Clear history
        </button>
      )}
      {history.length > 0 && confirming && (
        <div className="actions">
          <button
            type="button"
            className="danger"
            onClick={() => {
              onClear();
              setConfirming(false);
            }}
          >
            Confirm clearing
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
            }}
          >
            Keep it
          </button>
        </div>
      )}
    </section>
  );
}
