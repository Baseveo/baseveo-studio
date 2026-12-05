/**
 * The project Studio is connected to. It is kept in sessionStorage only, so the service_role
 * key is gone when the tab closes.
 * @module
 */
import { z } from 'zod';

/** Where a project's gateway is, and the key Studio uses to manage it. */
export const connectionSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  serviceKey: z.string().min(1),
  /** The schema the rest service exposes; Studio edits rows of this schema only. */
  schema: z.string().min(1),
});

/** A project Studio is connected to. */
export type Connection = z.infer<typeof connectionSchema>;

const storageKey = 'baseveo-studio.connection';

/** Reads the saved connection, or null when there is none or it is unreadable. */
export function loadConnection(storage: Storage): Connection | null {
  const saved = storage.getItem(storageKey);
  if (saved === null) {
    return null;
  }
  let parsedJSON: unknown;
  try {
    parsedJSON = JSON.parse(saved);
  } catch {
    storage.removeItem(storageKey);
    return null;
  }
  const parsed = connectionSchema.safeParse(parsedJSON);
  return parsed.success ? parsed.data : null;
}

/** Saves connection for the rest of the tab's life. */
export function saveConnection(storage: Storage, connection: Connection): void {
  storage.setItem(storageKey, JSON.stringify(connection));
}

/** Forgets the saved connection. */
export function clearConnection(storage: Storage): void {
  storage.removeItem(storageKey);
}
