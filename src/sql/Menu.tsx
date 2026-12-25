import { ChevronDown } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

interface MenuProps<Value extends string> {
  readonly label: string;
  /** Shown in place of the label, which names the button. */
  readonly icon?: ReactNode;
  readonly items: readonly { readonly value: Value; readonly label: string }[];
  readonly onChoose: (value: Value) => void;
}

/** A button that opens a list of actions. */
export function Menu<Value extends string>({ label, icon, items, onChoose }: MenuProps<Value>) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      setOpen(false);
      button.current?.focus();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined) {
      return;
    }
    event.preventDefault();
    const choices = [...event.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]')];
    const current = choices.findIndex((choice) => choice === document.activeElement);
    choices[(current + step + choices.length) % choices.length]?.focus();
  }

  return (
    <div
      className="menu"
      onKeyDown={moveFocus}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-label={icon === undefined ? undefined : label}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {icon ?? (
          <>
            {label}
            <ChevronDown size={14} aria-hidden="true" />
          </>
        )}
      </button>
      {open && (
        <div role="menu" aria-label={label}>
          {items.map((item, index) => (
            <button
              key={item.value}
              type="button"
              role="menuitem"
              autoFocus={index === 0}
              onClick={() => {
                setOpen(false);
                button.current?.focus();
                onChoose(item.value);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
