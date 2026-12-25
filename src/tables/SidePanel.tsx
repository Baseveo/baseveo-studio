import { useEffect, useRef, type ReactNode } from 'react';

interface SidePanelProps {
  readonly title: string;
  /** Takes more of the screen, for content laid out in columns. */
  readonly wide?: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** A panel over the side of the screen; the rest of the screen stays in use. Escape closes it. */
export function SidePanel({ title, wide = false, onClose, children }: SidePanelProps) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      // Of two panels, the last one covers the other.
      const onTop = [...document.querySelectorAll('.side-panel')].at(-1) === panel.current;
      if (event.key === 'Escape' && !event.defaultPrevented && onTop) {
        onClose();
      }
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose]);

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={title}
      className={wide ? 'side-panel wide' : 'side-panel'}
    >
      <header>
        <h3>{title}</h3>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </header>
      {children}
    </div>
  );
}
