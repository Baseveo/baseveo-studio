/**
 * The location of the self-hosted image: the browser's address and history.
 * @module
 */
import { useMemo, useSyncExternalStore } from 'react';

import { absolutePath, relativePath, type StudioLocation } from '../routing/location';

/** Sent on window after a navigation, since pushState fires no event of its own. */
const navigatedEvent = 'baseveo-studio:navigated';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(navigatedEvent, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(navigatedEvent, onChange);
  };
}

function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

/** Studio's location in the browser's address, under basePath. */
export function useBrowserLocation(basePath: string): StudioLocation {
  const current = useSyncExternalStore(subscribe, currentPath);
  return useMemo(
    () => ({
      // An address outside the base path opens the default screen.
      path: relativePath(basePath, current) ?? '/',
      href: (path) => absolutePath(basePath, path),
      navigate: (path) => {
        window.history.pushState(null, '', absolutePath(basePath, path));
        window.dispatchEvent(new Event(navigatedEvent));
      },
    }),
    [basePath, current],
  );
}
