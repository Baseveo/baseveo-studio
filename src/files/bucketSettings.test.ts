import type { Bucket } from '../api/schemas';
import { emptySettingsText, parseSettings, settingsText } from './bucketSettings';

const avatars: Bucket = {
  id: 'avatars',
  public: true,
  file_size_limit: 5 * 1024 * 1024,
  allowed_mime_types: ['image/png', 'image/*'],
  created_at: '2026-12-11T10:00:00Z',
};

describe('bucket settings', () => {
  it('sends no limit for empty fields', () => {
    expect(parseSettings(emptySettingsText)).toEqual({
      ok: true,
      settings: { public: false, fileSizeLimit: null, allowedMimeTypes: null },
    });
  });

  it('turns a size and its unit into bytes', () => {
    const parsed = parseSettings({ ...emptySettingsText, size: '1.5', unit: 'MB' });

    expect(parsed).toMatchObject({ settings: { fileSizeLimit: 1572864 } });
  });

  it('reads a list of media types, wildcards included, without repeats', () => {
    const parsed = parseSettings({
      ...emptySettingsText,
      mimeTypes: ' Image/PNG, image/*,image/png ,',
    });

    expect(parsed).toMatchObject({ settings: { allowedMimeTypes: ['image/png', 'image/*'] } });
  });

  it('refuses a size that is not a positive number', () => {
    expect(parseSettings({ ...emptySettingsText, size: '0' })).toMatchObject({ ok: false });
    expect(parseSettings({ ...emptySettingsText, size: 'ten' })).toMatchObject({ ok: false });
  });

  it('refuses something that is not a media type, and says which', () => {
    expect(parseSettings({ ...emptySettingsText, mimeTypes: 'image/png, pdf' })).toEqual({
      ok: false,
      message: 'pdf is not a media type: write image/png, or image/* for every image type.',
    });
  });

  it('shows a bucket limit in the largest whole unit', () => {
    expect(settingsText(avatars)).toEqual({
      public: true,
      size: '5',
      unit: 'MB',
      mimeTypes: 'image/png, image/*',
    });
  });
});
