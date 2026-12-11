/**
 * A bucket's visibility and limits as the Buckets screen edits them (studio #2), and their
 * conversion between the form's text and what the storage service takes.
 * @module
 */
import type { BucketSettings } from '../api/client';
import type { Bucket } from '../api/schemas';

/** Units of the size limit field. */
export const sizeUnits = ['KB', 'MB', 'GB'] as const;
/** A unit of the size limit field. */
export type SizeUnit = (typeof sizeUnits)[number];

const unitBytes = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 } as const satisfies Record<
  SizeUnit,
  number
>;

/** The form's text of a bucket's settings. */
export interface SettingsText {
  readonly public: boolean;
  /** Empty for no limit. */
  readonly size: string;
  readonly unit: SizeUnit;
  /** Comma separated; empty for any type. */
  readonly mimeTypes: string;
}

/** A form's text, or why it cannot be sent. */
export type ParsedSettings =
  | { readonly ok: true; readonly settings: BucketSettings }
  | { readonly ok: false; readonly message: string };

// type/subtype or type/*, as the storage service accepts them.
const mimeTypePattern = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/(\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/;

/** The form's text for a new bucket: private, no limit. */
export const emptySettingsText: SettingsText = {
  public: false,
  size: '',
  unit: 'MB',
  mimeTypes: '',
};

/** The form's text of bucket's current settings, in the largest unit that keeps a whole size. */
export function settingsText(bucket: Bucket): SettingsText {
  let size = '';
  let unit: SizeUnit = 'MB';
  if (bucket.file_size_limit !== null) {
    const whole = [...sizeUnits]
      .reverse()
      .find(
        (candidate) =>
          bucket.file_size_limit !== null && bucket.file_size_limit % unitBytes[candidate] === 0,
      );
    unit = whole ?? 'KB';
    size = String(Math.round((bucket.file_size_limit / unitBytes[unit]) * 1000) / 1000);
  }
  return {
    public: bucket.public,
    size,
    unit,
    mimeTypes: (bucket.allowed_mime_types ?? []).join(', '),
  };
}

/** Reads a form's text; the storage service checks the rest, such as its own size limit. */
export function parseSettings(text: SettingsText): ParsedSettings {
  let fileSizeLimit: number | null = null;
  if (text.size.trim() !== '') {
    const amount = Number(text.size.trim());
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, message: 'The size limit must be a positive number, or empty for none.' };
    }
    fileSizeLimit = Math.round(amount * unitBytes[text.unit]);
  }

  const mimeTypes = text.mimeTypes
    .split(',')
    .map((type) => type.trim().toLowerCase())
    .filter((type) => type !== '');
  const invalid = mimeTypes.find((type) => !mimeTypePattern.test(type));
  if (invalid !== undefined) {
    return {
      ok: false,
      message: `${invalid} is not a media type: write image/png, or image/* for every image type.`,
    };
  }

  return {
    ok: true,
    settings: {
      public: text.public,
      fileSizeLimit,
      allowedMimeTypes: mimeTypes.length === 0 ? null : [...new Set(mimeTypes)],
    },
  };
}
