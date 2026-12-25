/**
 * Lays out a script, on request only.
 * @module
 */
import { formatDialect, postgresql } from 'sql-formatter';

const withoutSpaces = (script: string) => script.replace(/\s+/g, '');

/**
 * The script laid out, with its words as written. Throws when the script cannot be read, or when
 * anything but spaces would change.
 */
export function formatScript(script: string): string {
  const formatted = formatDialect(script, { dialect: postgresql, linesBetweenQueries: 1 });
  if (withoutSpaces(formatted) !== withoutSpaces(script)) {
    throw new Error('The formatter changed more than spaces.');
  }
  return formatted;
}
