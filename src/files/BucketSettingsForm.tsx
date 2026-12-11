import { useState } from 'react';

import type { BucketSettings } from '../api/client';
import type { Bucket } from '../api/schemas';
import { parseSettings, settingsText, sizeUnits, type SettingsText } from './bucketSettings';
import { formatSize } from './formatSize';

interface SettingsFieldsProps {
  readonly text: SettingsText;
  readonly onChange: (text: SettingsText) => void;
}

/** The fields of a bucket's visibility and limits, shared by creation and editing. */
export function SettingsFields({ text, onChange }: SettingsFieldsProps) {
  return (
    <>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={text.public}
          onChange={(event) => {
            onChange({ ...text, public: event.target.checked });
          }}
        />
        Public <small>anyone can read its files without a key</small>
      </label>
      <div className="size-limit">
        <label>
          Largest file
          <input
            inputMode="decimal"
            placeholder="No limit"
            value={text.size}
            onChange={(event) => {
              onChange({ ...text, size: event.target.value });
            }}
          />
        </label>
        <label>
          Unit
          <select
            value={text.unit}
            onChange={(event) => {
              const unit = sizeUnits.find((candidate) => candidate === event.target.value);
              if (unit !== undefined) {
                onChange({ ...text, unit });
              }
            }}
          >
            {sizeUnits.map((unit) => (
              <option key={unit}>{unit}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Allowed file types
        <input
          placeholder="Any type, or image/*, application/pdf"
          value={text.mimeTypes}
          onChange={(event) => {
            onChange({ ...text, mimeTypes: event.target.value });
          }}
        />
      </label>
    </>
  );
}

/** One line on a bucket's visibility and limits. */
export function describeSettings(bucket: Bucket): string {
  return [
    bucket.public ? 'Public' : 'Private',
    bucket.file_size_limit === null
      ? 'no size limit of its own'
      : `files up to ${formatSize(bucket.file_size_limit)}`,
    bucket.allowed_mime_types === null
      ? 'any type'
      : `only ${bucket.allowed_mime_types.join(', ')}`,
  ].join(' · ');
}

interface BucketSettingsPanelProps {
  readonly bucket: Bucket;
  /** Resolves to an error message to show, or null once saved. */
  readonly onSave: (settings: BucketSettings) => Promise<string | null>;
}

/** A bucket's visibility and limits, and the form that changes them. */
export function BucketSettingsPanel({ bucket, onSave }: BucketSettingsPanelProps) {
  const [text, setText] = useState<SettingsText | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingPublic, setConfirmingPublic] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save(confirmed: boolean) {
    if (text === null) {
      return;
    }
    const parsed = parseSettings(text);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    // Making a bucket public opens every file in it to anyone: a second click says so first.
    if (parsed.settings.public && !bucket.public && !confirmed) {
      setConfirmingPublic(true);
      return;
    }
    setSaving(true);
    const failure = await onSave(parsed.settings);
    setSaving(false);
    setConfirmingPublic(false);
    setError(failure);
    if (failure === null) {
      setText(null);
    }
  }

  if (text === null) {
    return (
      <div className="bucket-settings">
        <p>{describeSettings(bucket)}</p>
        <button
          type="button"
          onClick={() => {
            setText(settingsText(bucket));
            setError(null);
          }}
        >
          Edit settings
        </button>
      </div>
    );
  }
  return (
    <form
      className="bucket-settings-form"
      aria-label={`Settings of ${bucket.id}`}
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
    >
      <SettingsFields
        text={text}
        onChange={(changed) => {
          setText(changed);
          setConfirmingPublic(false);
        }}
      />
      {error !== null && <p role="alert">{error}</p>}
      <div className="actions">
        {confirmingPublic ? (
          <button
            type="button"
            className="danger"
            disabled={saving}
            onClick={() => void save(true)}
          >
            Confirm: anyone can read every file of {bucket.id}
          </button>
        ) : (
          <button type="submit" disabled={saving}>
            Save settings
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setText(null);
            setConfirmingPublic(false);
            setError(null);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
