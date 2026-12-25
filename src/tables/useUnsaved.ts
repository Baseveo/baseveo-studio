/**
 * Work on a table that leaving it would lose.
 * @module
 */
import { useEffect } from 'react';

/** Tells onUnsaved while there is such work, and makes the browser ask before the page closes. */
export function useUnsaved(unsaved: boolean, onUnsaved: (unsaved: boolean) => void): void {
  useEffect(() => {
    if (!unsaved) {
      return;
    }
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    onUnsaved(true);
    window.addEventListener('beforeunload', warn);
    return () => {
      onUnsaved(false);
      window.removeEventListener('beforeunload', warn);
    };
  }, [unsaved, onUnsaved]);
}
