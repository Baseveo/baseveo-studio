/**
 * The files of a function, as the CLI and Studio upload them: texts by path under
 * baseveo/functions.
 * @module
 */
import type { FunctionSource, FunctionUpload } from '../api/functions';

const entryNames = ['index.ts', 'index.tsx', 'index.js'] as const;

/** The names a function may have, as the service checks them. */
export const functionName = /^[a-z][a-z0-9-]{0,62}$/;

/** What a new function starts from. */
export const newFunctionCode = `// A global variable stays for the next call, which may be another user's: never keep a user's data in one.
export default async (request: Request, context: any): Promise<Response> => {
  return Response.json({ message: \`Hello \${context.user?.id ?? 'visitor'}\` })
}
`;

/** The path of the file that starts the function, or null when the upload names none. */
export function entryOf(name: string, source: FunctionSource): string | null {
  const paths = Object.keys(source.sources ?? {});
  return entryNames.map((entry) => `${name}/${entry}`).find((path) => paths.includes(path)) ?? null;
}

/**
 * Whether code runs as it is written. Anything it imports is bundled by the CLI, which Studio
 * cannot do. Imports of types only are erased. The CLI has the same rule.
 */
export function importsNothing(entry: string, code: string): boolean {
  if (entry.endsWith('.tsx')) {
    return false;
  }
  const kept = code.replace(/^\s*import\s+type\s[^;'"]*from\s*(?:'[^'\n]*'|"[^"\n]*")\s*;?/gm, '');
  return !/\bimport\b|\bexport\b[^;(]*\bfrom\b/.test(kept);
}

/** The text of the settings: the author's own function.json, or the values that apply. */
export function settingsText(name: string, source: FunctionSource): string {
  return source.sources?.[`${name}/function.json`] ?? JSON.stringify(source.settings, null, 2);
}

/** Reads the text of the settings: a JSON object. */
export function parseSettings(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Builds the upload of an edited function, which keeps its other files. */
export function uploadOf(
  name: string,
  entry: string,
  code: string,
  settings: { readonly text: string; readonly values: Record<string, unknown> },
  source: FunctionSource | null,
): FunctionUpload {
  return {
    settings: settings.values,
    bundle: code,
    typescript: true,
    sources: { ...source?.sources, [entry]: code, [`${name}/function.json`]: settings.text },
    assets: source?.assets ?? {},
  };
}
