import { useState } from 'react';

import { savedScriptsError } from '../api/savedScripts';
import type { Destination } from './scriptTree';

/** A name and a folder, null for the top. */
export interface Place {
  readonly name: string;
  readonly folderId: string | null;
}

interface PlaceDialogProps {
  readonly title: string;
  /** What the button does, such as Save. */
  readonly action: string;
  readonly initial: Place;
  /** Which fields to ask for. */
  readonly fields: 'name' | 'folder' | 'both';
  readonly destinations: readonly Destination[];
  /** Does the work; when it fails, the dialog stays open and says why. */
  readonly onSubmit: (place: Place) => Promise<void>;
  readonly onClose: () => void;
}

/** Asks for the name of a script or a folder, and for the folder to put it in. */
export function PlaceDialog(props: PlaceDialogProps) {
  const { title, action, initial, fields, destinations, onSubmit, onClose } = props;
  const [name, setName] = useState(initial.name);
  const [folderId, setFolderId] = useState(initial.folderId);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  async function submit() {
    setWorking(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim(), folderId });
    } catch (caught) {
      setError(savedScriptsError(caught));
      setWorking(false);
    }
  }

  return (
    <div
      className="studio-overlay"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          onClose();
        }
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="place-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2>{title}</h2>
        {fields !== 'folder' && (
          <label>
            Name
            <input
              autoFocus
              required
              maxLength={255}
              value={name}
              onFocus={(event) => {
                event.target.select();
              }}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
          </label>
        )}
        {fields !== 'name' && (
          <label>
            Folder
            <select
              autoFocus={fields === 'folder'}
              value={folderId ?? ''}
              onChange={(event) => {
                setFolderId(event.target.value === '' ? null : event.target.value);
              }}
            >
              {destinations.map(({ id, path }) => (
                <option key={id ?? ''} value={id ?? ''}>
                  {path}
                </option>
              ))}
            </select>
          </label>
        )}
        {error !== null && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="submit" disabled={working || name.trim() === ''}>
            {action}
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
