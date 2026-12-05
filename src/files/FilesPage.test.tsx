import { fireEvent, render, screen, within } from '@testing-library/react';

import { createApiClient } from '../api/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { FilesPage, formatSize } from './FilesPage';

const connection = { url: 'http://127.0.0.1:54400', serviceKey: 'service-key', schema: 'public' };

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
    'GET /storage/v1/list/avatars': { body: [note] },
    ...routes,
  });
  render(<FilesPage client={createApiClient(connection, fake.fetch)} saveFile={saveFile} />);
  await screen.findByText('team/note.txt');
  return fake;
}

describe('FilesPage', () => {
  it('lists the files of the first bucket', async () => {
    await showFiles({});

    const cells = within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('cell');
    expect(cells.slice(0, 3).map((cell) => cell.textContent)).toEqual([
      'team/note.txt',
      '5 octets',
      'text/plain',
    ]);
  });

  it('uploads a file into the chosen folder', async () => {
    const fake = await showFiles({
      'POST /storage/v1/object/avatars/photos/me.png': { status: 201, body: note },
    });
    const file = new File(['png'], 'me.png', { type: 'image/png' });

    fireEvent.change(screen.getByLabelText(/Dossier d'envoi/), { target: { value: '/photos/' } });
    fireEvent.change(screen.getByLabelText(/Envoyer un fichier/), { target: { files: [file] } });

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

    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }));

    await vi.waitFor(() => {
      expect(saveFile).toHaveBeenCalled();
    });
    const [contents, name] = saveFile.mock.calls[0] ?? [];
    expect(name).toBe('note.txt');
    expect(await contents?.text()).toBe('hello');
  });

  it('creates a public bucket', async () => {
    const fake = await showFiles({
      'POST /storage/v1/bucket': { status: 201, body: { ...avatars, id: 'logos', public: true } },
    });

    fireEvent.change(screen.getByLabelText('Nom du nouveau bucket'), {
      target: { value: 'logos' },
    });
    fireEvent.click(screen.getByLabelText('Public'));
    fireEvent.click(screen.getByRole('button', { name: 'Créer le bucket' }));

    await vi.waitFor(() => {
      expect(fake.calls.find((call) => call.method === 'POST')?.body).toEqual({
        id: 'logos',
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

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le bucket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression du bucket' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      "delete the bucket's objects first",
    );
  });
});

describe('formatSize', () => {
  it.each([
    [5, '5 octets'],
    [1536, '1,5 Ko'],
    [5 * 1024 * 1024, '5 Mo'],
  ])('writes %i bytes as %s', (bytes, expected) => {
    expect(formatSize(bytes).replace(/\s/g, ' ')).toBe(expected);
  });
});
