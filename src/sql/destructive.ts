/**
 * Finds the statements that destroy data at a stroke, to ask before they run. It catches
 * mistakes and protects from nothing: it does not look into functions, DO blocks or strings, and
 * the owner of the database may run anything.
 * @module
 */
import { isWord, splitStatements, tokenize, type Token } from './tokens';

/** A statement to confirm. */
export interface DestructiveStatement {
  /** Counted from 1, in the text given. */
  readonly line: number;
  /** The start of the statement, on one line. */
  readonly text: string;
  readonly reason: string;
}

const isOpening = (token: Token) => token.kind === 'symbol' && token.text === '(';
const isClosing = (token: Token) => token.kind === 'symbol' && token.text === ')';

/** Whether a WHERE belongs to the command at start: not one of a subquery, nor of what follows. */
function hasWhere(statement: readonly Token[], start: number): boolean {
  let depth = 0;
  for (const token of statement.slice(start)) {
    if (isOpening(token)) {
      depth += 1;
    } else if (isClosing(token)) {
      depth -= 1;
      if (depth < 0) {
        return false;
      }
    } else if (depth === 0 && isWord(token, 'where')) {
      return true;
    }
  }
  return false;
}

/** Whether a command may start at index: first, in WITH … AS ( … ), after it, or explained. */
function startsCommand(statement: readonly Token[], index: number): boolean {
  const previous = statement[index - 1];
  if (previous === undefined) {
    return true;
  }
  if (isWord(statement[0], 'with')) {
    return isOpening(previous) || isClosing(previous);
  }
  // EXPLAIN runs its statement only with ANALYZE.
  return (
    isWord(statement[0], 'explain') &&
    statement.slice(0, index).some((token) => isWord(token, 'analyze')) &&
    (isClosing(previous) || isWord(previous, 'analyze') || isWord(previous, 'verbose'))
  );
}

/** What ALTER TABLE may drop without losing values. */
const harmlessDrops = ['constraint', 'not', 'default', 'expression', 'identity'] as const;

function reasonOf(statement: readonly Token[]): string | null {
  const [first] = statement;
  if (isWord(first, 'drop')) {
    return 'removes an object and what it holds';
  }
  if (isWord(first, 'truncate')) {
    return 'deletes every row';
  }
  if (isWord(first, 'alter')) {
    const drops = statement.some(
      (token, index) =>
        isWord(token, 'drop') &&
        !harmlessDrops.some((expected) => isWord(statement[index + 1], expected)),
    );
    return drops && isWord(statement[1], 'table') ? 'removes a column and its values' : null;
  }
  for (const [index, token] of statement.entries()) {
    if (startsCommand(statement, index) && !hasWhere(statement, index)) {
      if (isWord(token, 'delete')) {
        return 'deletes every row: it has no WHERE';
      }
      if (isWord(token, 'update')) {
        return 'changes every row: it has no WHERE';
      }
    }
  }
  return null;
}

/** The statements of script to confirm, in order. */
export function destructiveStatements(script: string): DestructiveStatement[] {
  return splitStatements(tokenize(script)).flatMap((statement) => {
    const reason = reasonOf(statement);
    const from = statement[0]?.from ?? 0;
    const text = script.slice(from, statement.at(-1)?.to).replace(/\s+/g, ' ');
    return reason === null
      ? []
      : [
          {
            line: script.slice(0, from).split('\n').length,
            text: text.length > 80 ? `${text.slice(0, 80)}…` : text,
            reason,
          },
        ];
  });
}
