import type { ReactNode } from 'react';

interface ConfirmDialogProps {
  readonly label: string;
  /** What agreeing does. */
  readonly confirm: string;
  /** What refusing does; it has the focus first. */
  readonly refuse: string;
  readonly onConfirm: () => void;
  readonly onRefuse: () => void;
  /** Another way to agree, offered first. */
  readonly alternative?: { readonly label: string; readonly onChoose: () => void };
  readonly children: ReactNode;
}

/** Asks before something that cannot be undone. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { label, confirm, refuse, onConfirm, onRefuse, alternative, children } = props;
  return (
    <div
      className="studio-overlay"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          onRefuse();
        }
      }}
    >
      <div role="alertdialog" aria-modal="true" aria-label={label}>
        {children}
        <div className="actions">
          <button type="button" autoFocus onClick={onRefuse}>
            {refuse}
          </button>
          {alternative !== undefined && (
            <button type="button" className="primary" onClick={alternative.onChoose}>
              {alternative.label}
            </button>
          )}
          <button type="button" className="danger" onClick={onConfirm}>
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
