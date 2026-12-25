interface UnsavedChangesProps {
  readonly table: string;
  readonly onLeave: () => void;
  readonly onStay: () => void;
}

/** Asks before edits that are not saved are lost. */
export function UnsavedChanges({ table, onLeave, onStay }: UnsavedChangesProps) {
  return (
    <div className="studio-overlay">
      <div role="alertdialog" aria-modal="true" aria-label="Unsaved changes">
        <p>The changes to {table} are not saved. Leaving the table drops them.</p>
        <div className="actions">
          <button type="button" autoFocus onClick={onStay}>
            Stay
          </button>
          <button type="button" className="danger" onClick={onLeave}>
            Leave without saving
          </button>
        </div>
      </div>
    </div>
  );
}
