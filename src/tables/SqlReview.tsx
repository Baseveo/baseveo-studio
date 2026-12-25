import { useState } from 'react';

import { ApiError, errorMessage, outcomeUnknown, type ApiClient } from '../api/client';

/** SQL to read before it runs. */
export interface Review {
  readonly title: string;
  readonly sql: string;
  /** What the SQL destroys, when it does; the user then types the table's name. */
  readonly destroys?: string;
}

interface SqlReviewProps {
  readonly client: ApiClient;
  /** The name to type before a change that destroys something. */
  readonly tableName: string;
  readonly review: Review;
  /** Hears that the SQL has run; resolves to what then went wrong, or null. */
  readonly onDone: () => Promise<string | null>;
  readonly onBack: () => void;
  /** Copies text to the clipboard; replaced in tests. */
  readonly copyText?: (text: string) => Promise<void>;
}

/** Shows the SQL of a change, and runs it in one transaction once the user agrees. */
export function SqlReview({
  client,
  tableName,
  review,
  onDone,
  onBack,
  copyText = (text) => navigator.clipboard.writeText(text),
}: SqlReviewProps) {
  const [typedName, setTypedName] = useState('');
  const [error, setError] = useState<{ message: string; position?: number | undefined } | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [state, setState] = useState<'ready' | 'running' | 'done'>('ready');
  const confirmed = review.destroys === undefined || typedName === tableName;

  async function run() {
    setState('running');
    setError(null);
    try {
      await client.runQuery(review.sql);
    } catch (caught) {
      const doubt = outcomeUnknown(caught)
        ? ' It is not known whether the SQL ran: check the table before you run it again.'
        : '';
      setError({
        message: `${errorMessage(caught)}${doubt}`,
        position: caught instanceof ApiError ? caught.position : undefined,
      });
      setState('ready');
      return;
    }
    setState('done');
    const problem = await onDone();
    if (problem !== null) {
      setError({ message: problem });
    }
  }

  async function copy() {
    try {
      await copyText(review.sql);
      setNotice('SQL copied: paste it into a new migration (baseveo migration new).');
    } catch {
      setNotice('The clipboard is not available: select the SQL and copy it.');
    }
  }

  return (
    <section aria-label="Review" className="sql-review">
      <h4>{review.title}</h4>
      <figure className="policy-sql">
        <figcaption>SQL that will run, in one transaction</figcaption>
        <Script sql={review.sql} position={error?.position} />
      </figure>
      <p className="warning">
        Once it has run, this project differs from its migrations until this SQL is in one of them:
        copy it to keep it in Git.
      </p>
      {review.destroys !== undefined && (
        <>
          <p role="alert">{review.destroys} This cannot be undone.</p>
          <label>
            Type {tableName} to confirm
            <input
              value={typedName}
              onChange={(event) => {
                setTypedName(event.target.value);
              }}
            />
          </label>
        </>
      )}
      {error !== null && <p role="alert">{error.message}</p>}
      {notice !== null && <p role="status">{notice}</p>}
      <div className="actions">
        <button
          type="button"
          className={review.destroys === undefined ? 'primary' : 'danger'}
          disabled={!confirmed || state !== 'ready'}
          onClick={() => void run()}
        >
          {state === 'running' ? 'Running…' : 'Run'}
        </button>
        <button type="button" onClick={() => void copy()}>
          Copy
        </button>
        <button type="button" disabled={state === 'running'} onClick={onBack}>
          Back
        </button>
      </div>
    </section>
  );
}

/** The SQL, with the word at position (from 1, in characters) marked when Postgres refused it. */
function Script({
  sql,
  position,
}: {
  readonly sql: string;
  readonly position: number | undefined;
}) {
  if (position === undefined) {
    return <pre>{sql}</pre>;
  }
  const characters = Array.from(sql);
  const before = characters.slice(0, position - 1).join('');
  const rest = characters.slice(position - 1).join('');
  const word = /^(?:"(?:[^"]|"")*"|[\p{L}\p{N}_]+|.)/su.exec(rest)?.[0] ?? '';
  return (
    <pre>
      {before}
      <mark>{word === '' ? ' ' : word}</mark>
      {rest.slice(word.length)}
    </pre>
  );
}
