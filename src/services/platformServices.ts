/**
 * The backend services Studio manages. Order matches the navigation menu.
 * @module
 */

/** A Baseforge backend service as shown in Studio. */
export interface PlatformService {
  readonly name: string;
  readonly label: string;
}

/** Every service of a Baseforge project. */
export const platformServices = [
  { name: 'auth', label: 'Authentification' },
  { name: 'rest', label: 'Base de données' },
  { name: 'storage', label: 'Stockage' },
  { name: 'realtime', label: 'Temps réel' },
] as const satisfies readonly PlatformService[];
