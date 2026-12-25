import { fireEvent, render, screen, within } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { FilesPage } from './FilesPage';
import { formatSize } from './formatSize';

const avatars = { id: 'avatars', public: false, created_at: '2026-12-05T10:00:00Z' };
const note = {
  bucket: 'avatars',
  name: 'team/note.txt',
  size: 5,
  content_type: 'text/plain',
  created_at: '2026-12-05T10:00:00Z',
  updated_at: '2026-12-05T10:00:00Z',
};

async function showFiles(
  routes: Parameters<typeof fakeFetch>[0],
  saveFile: (contents: Blob, name: string) => void = () => undefined,
) {
  const fake = fakeFetch({
    'GET /storage/v1/bucket': { body: [avatars] },
    'GET /storage/v1/list/avatars': { body: { objects: [note], next_after: null } },
    ...routes,
  });
  render(<FilesPage client={testClient(fake.fetch)} saveFile={saveFile} />);
  await screen.findByText('team/note.txt');
  return fake;
}

describe('FilesPage', () => {
  it('lists the files of the first bucket', async () => {
    await showFiles({});

    const cells = within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('cell');
    expect(cells.slice(0, 3).map((cell) => cell.textContent)).toEqual([
      'team/note.txt',
      '5 bytes',
      'text/plain',
    ]);
  });

  it('uploads a file into the chosen folder', async () => {
    const fake = await showFiles({
      'POST /storage/v1/object/avatars/photos/me.png': { status: 201, body: note },
    });
    const file = new File(['png'], 'me.png', { type: 'image/png' });

    fireEvent.change(screen.getByLabelText(/Upload folder/), { target: { value: '/photos/' } });
    fireEvent.change(screen.getByLabelText(/Upload a file/), { target: { files: [file] } });

    await screen.findByText('team/note.txt');
    await vi.waitFor(() => {
      expect(fake.calls.some((call) => call.method === 'POST')).toBe(true);
    });
    const post = fake.calls.find((call) => call.method === 'POST');
    expect(post?.url.pathname).toBe('/storage/v1/object/avatars/photos/me.png');
    expect(post?.rawBody).toBe(file);
  });

  it('saves a downloaded file under its own name', async () => {
    const saveFile = vi.fn<(contents: Blob, name: string) => void>();
    await showFiles(
      { 'GET /storage/v1/object/avatars/team/note.txt': { file: 'hello' } },
      saveFile,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Download' }));

    await vi.waitFor(() => {
      expect(saveFile).toHaveBeenCalled();
    });
    const [contents, name] = saveFile.mock.calls[0] ?? [];
    expect(name).toBe('note.txt');
    expect(await contents?.text()).toBe('hello');
  });

  it('creates a public bucket with its limits', async () => {
    const fake = await showFiles({
      'POST /storage/v1/bucket': { status: 201, body: { ...avatars, id: 'logos', public: true } },
    });
    const form = within(screen.getByRole('form', { name: 'New bucket' }));

    fireEvent.change(form.getByLabelText('New bucket name'), { target: { value: 'logos' } });
    fireEvent.click(form.getByLabelText(/^Public/));
    fireEvent.change(form.getByLabelText('Largest file'), { target: { value: '2' } });
    fireEvent.change(form.getByLabelText('Allowed file types'), {
      target: { value: 'image/svg+xml, image/png' },
    });
    fireEvent.click(form.getByRole('button', { name: 'Create bucket' }));

    await vi.waitFor(() => {
      expect(fake.calls.find((call) => call.method === 'POST')?.body).toEqual({
        id: 'logos',
        public: true,
        file_size_limit: 2 * 1024 * 1024,
        allowed_mime_types: ['image/svg+xml', 'image/png'],
      });
    });
  });

  it('refuses a type that is not a media type before sending anything', async () => {
    const fake = await showFiles({});
    const form = within(screen.getByRole('form', { name: 'New bucket' }));

    fireEvent.change(form.getByLabelText('New bucket name'), { target: { value: 'logos' } });
    fireEvent.change(form.getByLabelText('Allowed file types'), { target: { value: 'png' } });
    fireEvent.click(form.getByRole('button', { name: 'Create bucket' }));

    expect((await form.findByRole('alert')).textContent).toMatch(/^png is not a media type/);
    expect(fake.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('shows the selected bucket visibility and limits', async () => {
    await showFiles({
      'GET /storage/v1/bucket': {
        body: [{ ...avatars, file_size_limit: 1048576, allowed_mime_types: ['image/*'] }],
      },
    });

    expect(screen.getByText('Private · files up to 1 MB · only image/*')).toBeDefined();
  });

  it('removes a limit when its field is emptied', async () => {
    const limited = { ...avatars, file_size_limit: 1048576, allowed_mime_types: ['image/*'] };
    const fake = await showFiles({
      'GET /storage/v1/bucket': { body: [limited] },
      'PUT /storage/v1/bucket/avatars': { body: limited },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit settings' }));
    const form = within(screen.getByRole('form', { name: 'Settings of avatars' }));
    fireEvent.change(form.getByLabelText('Largest file'), { target: { value: '' } });
    fireEvent.click(form.getByRole('button', { name: 'Save settings' }));

    await screen.findByRole('button', { name: 'Edit settings' });
    expect(fake.calls.find((call) => call.method === 'PUT')?.body).toEqual({
      public: false,
      file_size_limit: null,
      allowed_mime_types: ['image/*'],
    });
  });

  it('makes a bucket public only after confirmation', async () => {
    const fake = await showFiles({
      'PUT /storage/v1/bucket/avatars': { body: { ...avatars, public: true } },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit settings' }));
    const form = within(screen.getByRole('form', { name: 'Settings of avatars' }));
    fireEvent.click(form.getByLabelText(/^Public/));
    fireEvent.click(form.getByRole('button', { name: 'Save settings' }));
    expect(fake.calls.some((call) => call.method === 'PUT')).toBe(false);
    fireEvent.click(form.getByRole('button', { name: /^Confirm: anyone can read/ }));

    await vi.waitFor(() => {
      expect(fake.calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
        public: true,
      });
    });
  });

  it('explains why a bucket could not be deleted', async () => {
    await showFiles({
      'DELETE /storage/v1/bucket/avatars': {
        status: 409,
        body: { error: 'bucket_not_empty', message: "delete the bucket's objects first" },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Delete bucket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm bucket deletion' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      "delete the bucket's objects first",
    );
  });
});

describe('formatSize', () => {
  it.each([
    [5, '5 bytes'],
    [1536, '1.5 KB'],
    [5 * 1024 * 1024, '5 MB'],
  ])('writes %i bytes as %s', (bytes, expected) => {
    expect(formatSize(bytes).replace(/\s/g, ' ')).toBe(expected);
  });
});
