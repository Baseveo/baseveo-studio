import { Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { isEdited, type OpenTabs, type Tab } from './tabs';

interface TabBarProps {
  readonly open: OpenTabs;
  readonly onShow: (id: string) => void;
  readonly onAdd: () => void;
  readonly onClose: (tab: Tab) => void;
  readonly onRename: (id: string, name: string) => void;
  /** Puts a tab at a place, counted from 0. */
  readonly onMove: (id: string, place: number) => void;
}

/** The open scripts. A double click renames one, and dragging it moves it. */
export function TabBar({ open, onShow, onAdd, onClose, onRename, onMove }: TabBarProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<string | null>(null);

  // A tab opened by the screen may be out of sight, at the end of the bar.
  useEffect(() => {
    bar.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [open.activeId]);

  function pressKey(event: KeyboardEvent<HTMLButtonElement>, tab: Tab, place: number) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.key === 'F2') {
      setRenaming(tab.id);
    } else if (event.key === 'Delete') {
      onClose(tab);
    } else if (step !== undefined && event.altKey) {
      onMove(tab.id, place + step);
    } else if (step !== undefined) {
      const next = open.tabs[(place + step + open.tabs.length) % open.tabs.length];
      if (next !== undefined) {
        onShow(next.id);
        bar.current?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
      }
    } else {
      return;
    }
    event.preventDefault();
  }

  return (
    <div className="sql-tabs">
      <div ref={bar} role="tablist" aria-label="Open scripts">
        {open.tabs.map((tab, place) => (
          <div
            key={tab.id}
            role="presentation"
            className={tab.id === open.activeId ? 'current' : undefined}
            draggable={renaming !== tab.id}
            onDragStart={() => {
              setDragged(tab.id);
            }}
            onDragOver={(event) => {
              if (dragged !== null) {
                event.preventDefault();
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged !== null) {
                onMove(dragged, place);
              }
            }}
            onDragEnd={() => {
              setDragged(null);
            }}
          >
            {renaming === tab.id ? (
              <TabName
                name={tab.name}
                onDone={(name) => {
                  setRenaming(null);
                  if (name !== null) {
                    onRename(tab.id, name);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                role="tab"
                data-tab={tab.id}
                aria-selected={tab.id === open.activeId}
                aria-controls="sql-script"
                tabIndex={tab.id === open.activeId ? 0 : -1}
                title="Double click or F2 to rename, drag or Alt+arrow to move"
                onClick={() => {
                  onShow(tab.id);
                }}
                onDoubleClick={() => {
                  setRenaming(tab.id);
                }}
                onKeyDown={(event) => {
                  pressKey(event, tab, place);
                }}
              >
                {tab.name}
                {isEdited(tab) && <span className="edited" role="img" aria-label="not saved" />}
              </button>
            )}
            <button
              type="button"
              className="close"
              aria-label={`Close ${tab.name}`}
              onClick={() => {
                onClose(tab);
              }}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="add" aria-label="New tab" onClick={onAdd}>
        <Plus size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

function TabName({
  name,
  onDone,
}: {
  readonly name: string;
  /** Hears the new name, or null when it stays as it was. */
  readonly onDone: (name: string | null) => void;
}) {
  const [typed, setTyped] = useState(name);
  const chosen = typed.trim() === '' || typed.trim() === name ? null : typed.trim();
  return (
    <input
      aria-label="Name of the script"
      autoFocus
      maxLength={255}
      value={typed}
      onChange={(event) => {
        setTyped(event.target.value);
      }}
      onBlur={() => {
        onDone(chosen);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          onDone(chosen);
        } else if (event.key === 'Escape') {
          onDone(null);
        }
      }}
    />
  );
}
