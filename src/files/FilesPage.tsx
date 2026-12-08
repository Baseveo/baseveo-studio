import { useCallback, useEffect, useState, type SubmitEvent } from 'react';

import { errorMessage, type ApiClient } from '../api/client';
import type { Bucket, StoredObject } from '../api/schemas';

/** Files per page of a bucket. */
export const filesPerPage = 100;

interface FilesPageProps {
  readonly client: ApiClient;
  /** Saves downloaded contents on the user's machine; replaced in tests. */
  readonly saveFile?: (contents: Blob, name: string) => void;
}

/** Buckets of the project beside the files of the selected one. */
export function FilesPage({ client, saveFile = saveWithLink }: FilesPageProps) {
  const [buckets, setBuckets] = useState<Bucket[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState(false);

  const loadBuckets = useCallback(async () => {
    try {
      const listed = await client.listBuckets();
      setBuckets(listed);
      setSelectedId((previous) =>
        listed.some((bucket) => bucket.id === previous) ? previous : (listed[0]?.id ?? null),
      );
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [client]);

  useEffect(() => {
    void loadBuckets();
  }, [loadBuckets]);

  async function createBucket(id: string, isPublic: boolean): Promise<string | null> {
    try {
      await client.createBucket(id, isPublic);
    } catch (caught) {
      return errorMessage(caught);
    }
    setSelectedId(id);
    await loadBuckets();
    return null;
  }

  async function deleteBucket(id: string) {
    try {
      await client.deleteBucket(id);
      setPendingDelete(false);
      await loadBuckets();
    } catch (caught) {
      setPendingDelete(false);
      setError(errorMessage(caught));
    }
  }

  if (buckets === null) {
    return error === null ? <p>Loading buckets…</p> : <p role="alert">{error}</p>;
  }
  const selected = buckets.find((bucket) => bucket.id === selectedId);
  return (
    <div className="tables-page">
      <aside>
        <h2>Buckets</h2>
        <ul>
          {buckets.map((bucket) => (
            <li key={bucket.id}>
              <button
                type="button"
                aria-current={bucket.id === selectedId ? 'true' : undefined}
                onClick={() => {
                  setSelectedId(bucket.id);
                  setPendingDelete(false);
                  setError(null);
                }}
              >
                {bucket.id} {bucket.public && <small>public</small>}
              </button>
            </li>
          ))}
        </ul>
        <NewBucketForm onCreate={createBucket} />
      </aside>
      <div>
        {error !== null && <p role="alert">{error}</p>}
        {selected !== undefined && (
          <>
            <div className="actions">
              {pendingDelete ? (
                <>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => void deleteBucket(selected.id)}
                  >
                    Confirm bucket deletion
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDelete(false);
                    }}
                  >
                    Keep
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPendingDelete(true);
                    setError(null);
                  }}
                >
                  Delete bucket
                </button>
              )}
            </div>
            <BucketFiles key={selected.id} client={client} bucket={selected} saveFile={saveFile} />
          </>
        )}
      </div>
    </div>
  );
}

interface BucketFilesProps {
  readonly client: ApiClient;
  readonly bucket: Bucket;
  readonly saveFile: (contents: Blob, name: string) => void;
}

/** Files of one bucket, a page at a time, with upload, download and delete. */
function BucketFiles({ client, bucket, saveFile }: BucketFilesProps) {
  const [files, setFiles] = useState<StoredObject[] | null>(null);
  const [prefix, setPrefix] = useState('');
  const [offset, setOffset] = useState(0);
  const [folder, setFolder] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFiles(await client.listObjects(bucket.id, { prefix, limit: filesPerPage, offset }));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [client, bucket, prefix, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  async function upload(selection: FileList | null) {
    const file = selection?.[0];
    if (file === undefined) {
      return;
    }
    const cleanFolder = folder.replace(/^\/+|\/+$/g, '');
    try {
      await client.uploadObject(
        bucket.id,
        cleanFolder === '' ? file.name : `${cleanFolder}/${file.name}`,
        file,
      );
      await load();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function download(file: StoredObject) {
    try {
      saveFile(
        await client.downloadObject(bucket.id, file.name),
        file.name.split('/').pop() ?? file.name,
      );
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function confirmDelete(file: StoredObject) {
    try {
      await client.deleteObject(bucket.id, file.name);
      setPendingDelete(null);
      await load();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <section aria-label={`Bucket ${bucket.id}`}>
      <header className="table-header">
        <h2>{bucket.id}</h2>
        {bucket.public && (
          <p className="warning">Public bucket: anyone can read its files without a key.</p>
        )}
        <label>
          Filter by name prefix{' '}
          <input
            type="search"
            value={prefix}
            onChange={(event) => {
              setPrefix(event.target.value);
              setOffset(0);
            }}
          />
        </label>
        <label>
          Upload folder{' '}
          <input
            value={folder}
            placeholder="photos/2026"
            onChange={(event) => {
              setFolder(event.target.value);
            }}
          />
        </label>
        <label>
          Upload a file{' '}
          <input
            type="file"
            onChange={(event) => {
              void upload(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
      </header>

      {error !== null && <p role="alert">{error}</p>}

      {files === null ? (
        <p>Loading files…</p>
      ) : (
        <>
          <div className="grid">
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Size</th>
                  <th scope="col">Type</th>
                  <th scope="col">Modified</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {files.map((file) => (
                  <tr key={file.name}>
                    <td>{file.name}</td>
                    <td>{formatSize(file.size)}</td>
                    <td>{file.content_type}</td>
                    <td>{new Date(file.updated_at).toLocaleString('en-US')}</td>
                    <td className="actions">
                      <button type="button" onClick={() => void download(file)}>
                        Download
                      </button>
                      {pendingDelete === file.name ? (
                        <>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void confirmDelete(file)}
                          >
                            Confirm deletion
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDelete(null);
                            }}
                          >
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingDelete(file.name);
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {files.length === 0 && <p>No files.</p>}
          <nav className="pages" aria-label="File pages">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => {
                setOffset(Math.max(0, offset - filesPerPage));
              }}
            >
              Previous
            </button>
            <button
              type="button"
              // A full page may have a next one; a shorter page is the last.
              disabled={files.length < filesPerPage}
              onClick={() => {
                setOffset(offset + filesPerPage);
              }}
            >
              Next
            </button>
          </nav>
        </>
      )}
    </section>
  );
}

interface NewBucketFormProps {
  /** Resolves to an error message to show, or null once the bucket exists. */
  readonly onCreate: (id: string, isPublic: boolean) => Promise<string | null>;
}

function NewBucketForm({ onCreate }: NewBucketFormProps) {
  const [id, setId] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const failure = await onCreate(id, isPublic);
    setError(failure);
    if (failure === null) {
      setId('');
      setIsPublic(false);
    }
  }

  return (
    <form className="bucket-form" aria-label="New bucket" onSubmit={(event) => void submit(event)}>
      <label>
        New bucket name
        <input
          required
          value={id}
          onChange={(event) => {
            setId(event.target.value);
          }}
        />
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={isPublic}
          onChange={(event) => {
            setIsPublic(event.target.checked);
          }}
        />{' '}
        Public
      </label>
      {error !== null && <p role="alert">{error}</p>}
      <button type="submit">Create bucket</button>
    </form>
  );
}

/** Size in bytes written for people: 1,234 bytes, 12.3 KB, 4.5 MB. */
export function formatSize(bytes: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB'] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 ? 0 : 1;
  return `${value.toLocaleString('en-US', { maximumFractionDigits: digits })} ${units[unit] ?? ''}`;
}

/** Saves contents through a temporary link, the way browsers download a generated file. */
function saveWithLink(contents: Blob, name: string) {
  const url = URL.createObjectURL(contents);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
