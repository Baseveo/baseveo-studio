/**
 * Splits an SQL script the way Postgres reads it, for the checks and completions that must not be
 * fooled by a word in a comment, a string or a function body.
 * @module
 */

/** A piece of a script; comments and spaces are left out. */
export interface Token {
  readonly kind: 'word' | 'quoted' | 'string' | 'symbol';
  /** As written. */
  readonly text: string;
  /** Offsets in the script, as JavaScript counts characters. */
  readonly from: number;
  readonly to: number;
}

// Each pattern is tried at the current place, in this order. What is not closed runs to the end.
const space = /\s+|--[^\r\n]*/y;
const escapeString = /e'(?:[^'\\]|\\[^]|'')*(?:'|$)/iy;
const plainString = /'(?:[^']|'')*(?:'|$)/y;
const quotedName = /"(?:[^"]|"")*(?:"|$)/y;
const dollarQuote = /\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$/uy;
const word = /[\p{L}\p{N}_][\p{L}\p{N}_$]*/uy;

function match(pattern: RegExp, script: string, from: number): string | null {
  pattern.lastIndex = from;
  return pattern.exec(script)?.[0] ?? null;
}

/** The end of the block comment that starts at from; Postgres nests them. */
function endOfComment(script: string, from: number): number {
  const mark = /\/\*|\*\//g;
  mark.lastIndex = from;
  let depth = 0;
  for (let found = mark.exec(script); found !== null; found = mark.exec(script)) {
    depth += found[0] === '/*' ? 1 : -1;
    if (depth === 0) {
      return mark.lastIndex;
    }
  }
  return script.length;
}

/** The tokens of script, in order. */
export function tokenize(script: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  const take = (kind: Token['kind'], text: string) => {
    tokens.push({ kind, text, from: at, to: at + text.length });
    at += text.length;
  };
  while (at < script.length) {
    const skipped = match(space, script, at);
    if (skipped !== null) {
      at += skipped.length;
      continue;
    }
    if (script.startsWith('/*', at)) {
      at = endOfComment(script, at);
      continue;
    }
    const text = match(escapeString, script, at) ?? match(plainString, script, at);
    if (text !== null) {
      take('string', text);
      continue;
    }
    const name = match(quotedName, script, at);
    if (name !== null) {
      take('quoted', name);
      continue;
    }
    const opening = match(dollarQuote, script, at);
    if (opening !== null) {
      const end = script.indexOf(opening, at + opening.length);
      take('string', script.slice(at, end === -1 ? script.length : end + opening.length));
      continue;
    }
    const plain = match(word, script, at);
    if (plain !== null) {
      take('word', plain);
      continue;
    }
    take('symbol', script.charAt(at));
  }
  return tokens;
}

/** Whether token is the SQL word expected, written in lowercase here. */
export function isWord(token: Token | undefined, expected: string): boolean {
  return token?.kind === 'word' && token.text.toLowerCase() === expected;
}

/** The statements of a script, without the semicolons that end them; none is empty. */
export function splitStatements(tokens: readonly Token[]): Token[][] {
  const statements: Token[][] = [];
  let current: Token[] = [];
  // Inside BEGIN ATOMIC … END, the body of an SQL function, a semicolon does not end it.
  let body = 0;
  tokens.forEach((token, index) => {
    if (isWord(token, 'begin') && isWord(tokens[index + 1], 'atomic')) {
      body = 1;
    } else if (body > 0 && isWord(token, 'case')) {
      body += 1;
    } else if (body > 0 && isWord(token, 'end')) {
      body -= 1;
    }
    if (token.kind === 'symbol' && token.text === ';' && body === 0) {
      if (current.length > 0) {
        statements.push(current);
      }
      current = [];
    } else {
      current.push(token);
    }
  });
  if (current.length > 0) {
    statements.push(current);
  }
  return statements;
}

/** The name a token stands for: an unquoted one is lowercase, as Postgres reads it. */
export function nameOf(token: Token | undefined): string | null {
  if (token?.kind === 'word') {
    return token.text.toLowerCase();
  }
  return token?.kind === 'quoted' ? token.text.slice(1, -1).replaceAll('""', '"') : null;
}
