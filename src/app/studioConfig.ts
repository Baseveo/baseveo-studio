/**
 * Studio's settings, which the image's server gives at /api/config (decision 0033).
 * @module
 */
import { z } from 'zod';

const configSchema = z.object({ schema: z.string().min(1) });

/** What the image's server tells the page. */
export type StudioConfig = z.infer<typeof configSchema>;

/** Reads the settings from the server at origin; throws an Error with a message for the page. */
export async function readStudioConfig(
  origin: string,
  fetchFunction: typeof fetch,
): Promise<StudioConfig> {
  let response: Response;
  try {
    response = await fetchFunction(`${origin}/api/config`);
  } catch {
    throw new Error('Studio could not reach its server.');
  }
  if (!response.ok) {
    throw new Error(`Studio's server answered HTTP ${String(response.status)} for its settings.`);
  }
  const config = configSchema.safeParse(await response.json().catch(() => undefined));
  if (!config.success) {
    throw new Error("Studio's server sent settings it cannot read.");
  }
  return config.data;
}
