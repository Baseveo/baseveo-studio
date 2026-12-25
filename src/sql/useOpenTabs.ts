import { useEffect, useRef, useState } from 'react';

import { addTab, adoptTabs, parseTabs, type OpenTabs } from './tabs';

/** The open tabs, and how to change them. */
export interface OpenTabsState {
  readonly open: OpenTabs;
  /** The tabs with the last key typed, which the screen may not show yet. */
  readonly latest: () => OpenTabs;
  readonly change: (change: (current: OpenTabs) => OpenTabs) => void;
  /** Whether the browser refused to keep the tabs. */
  readonly refused: boolean;
}

/** Keeps the tabs in storage under key, and follows those of the browser's other windows. */
export function useOpenTabs(storage: Storage, key: string): OpenTabsState {
  const [open, setOpen] = useState<OpenTabs>(() => parseTabs(storage.getItem(key)) ?? addTab(null));
  const [refused, setRefused] = useState(false);
  // Two changes may come before the next rendering, such as from an answer and from the user.
  const latest = useRef(open);

  useEffect(() => {
    function follow(event: StorageEvent) {
      const stored = event.storageArea === storage && event.key === key ? event.newValue : null;
      const tabs = parseTabs(stored);
      if (tabs !== null) {
        latest.current = adoptTabs(latest.current, tabs);
        setOpen(latest.current);
      }
    }
    window.addEventListener('storage', follow);
    return () => {
      window.removeEventListener('storage', follow);
    };
  }, [storage, key]);

  return {
    open,
    refused,
    latest: () => latest.current,
    change: (change) => {
      latest.current = change(latest.current);
      setOpen(latest.current);
      try {
        storage.setItem(key, JSON.stringify(latest.current));
        setRefused(false);
      } catch {
        setRefused(true);
      }
    },
  };
}
