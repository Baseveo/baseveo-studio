import { useCallback, useEffect, useState, type SubmitEvent } from 'react';

import { errorMessage, type ApiClient, type BucketSettings, type ObjectOrder } from '../api/client';
import type { Bucket, StoredObject } from '../api/schemas';
import { BucketSettingsPanel, SettingsFields } from './BucketSettingsForm';
import { emptySettingsText, parseSettings, type SettingsText } from './bucketSettings';
import { FileSortHeader } from './FileSortHeader';
import { saveWithLink } from './saveWithLink';
import { formatSize } from './formatSize';
import { firstFiles, useFiles, type FileQuery } from './useFiles';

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

  async function createBucket(id: string, settings: BucketSettings): Promise<string | null> {
    try {
      await client.createBucket(id, settings);
    } catch (caught) {
      return errorMessage(caught);
    }
    setSelectedId(id);
    await loadBuckets();
    return null;
  }

  async function updateBucket(id: string, settings: BucketSettings): Promise<string | null> {
    try {
      await client.updateBucket(id, settings);
    } catch (caught) {
      return errorMessage(caught);
    }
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
            <BucketSettingsPanel
              key={`settings-${selected.id}`}
              bucket={selected}
              onSave={(settings) => updateBucket(selected.id, settings)}
            />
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

/** Files of one bucket, searched, sorted, a page at a time, with upload, download and delete. */
function BucketFiles({ client, bucket, saveFile }: BucketFilesProps) {
  const [query, setQuery] = useState(firstFiles);
  const { shown, next, error, loading, reload } = useFiles(client, bucket.id, query);
  const [folder, setFolder] = useState('');
  /** Why the last upload, download or deletion failed. */
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  /** Shows other files: a deletion waiting for its confirmation does not follow. */
  function show(changes: Partial<FileQuery>) {
    // Another list starts at its first page, unless changes say which page.
    setQuery({ ...query, starts: [], ...changes });
    setPendingDelete(null);
    setActionError(null);
  }

  function sortBy({ sort, direction }: ObjectOrder) {
    show({ sort, direction });
  }

  async function upload(selection: FileList | null) {
    const file = selection?.[0];
    if (file === undefined) {
      return;
    }
    setActionError(null);
    const cleanFolder = folder.replace(/^\/+|\/+$/g, '');
    try {
      await client.uploadObject(
        bucket.id,
        cleanFolder === '' ? file.name : `${cleanFolder}/${file.name}`,
        file,
      );
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  async function download(file: StoredObject) {
    setActionError(null);
    try {
      saveFile(
        await client.downloadObject(bucket.id, file.name),
        file.name.split('/').pop() ?? file.name,
      );
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  async function confirmDelete(file: StoredObject) {
    setActionError(null);
    try {
      await client.deleteObject(bucket.id, file.name);
      // Another file may be waiting for its confirmation by now.
      setPendingDelete((pending) => (pending === file.name ? null : pending));
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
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
            value={query.prefix}
            onChange={(event) => {
              show({ prefix: event.target.value });
            }}
          />
        </label>
        <label>
          Search in names{' '}
          <input
            type="search"
            value={query.search}
            title="Finds the text after the name prefix, whatever its case"
            onChange={(event) => {
              show({ search: event.target.value });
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
            // The browser offers the accepted types first; the storage service still checks.
            accept={bucket.allowed_mime_types?.join(',')}
            onChange={(event) => {
              void upload(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
      </header>

      {actionError !== null && <p role="alert">{actionError}</p>}
      {error !== null && <p role="alert">{error}</p>}

      {shown === null ? (
        loading && <p>Loading files…</p>
      ) : (
        <>
          <div className="grid" aria-busy={loading}>
            <table>
              <thead>
                <tr>
                  <FileSortHeader by="name" order={query} onSort={sortBy}>
                    Name
                  </FileSortHeader>
                  <FileSortHeader by="size" order={query} onSort={sortBy}>
                    Size
                  </FileSortHeader>
                  <th scope="col">Type</th>
                  <FileSortHeader by="updated_at" order={query} onSort={sortBy}>
                    Modified
                  </FileSortHeader>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.objects.map((file) => (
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
          {shown.objects.length === 0 && !loading && error === null && (
            <p>{query.prefix + query.search === '' ? 'No files.' : 'No matching files.'}</p>
          )}
          <nav className="pages" aria-label="File pages">
            <button
              type="button"
              disabled={query.starts.length === 0 || loading}
              onClick={() => {
                show({ starts: query.starts.slice(0, -1) });
              }}
            >
              Previous
            </button>
            <span>{loading ? 'Loading…' : `Page ${String(query.starts.length + 1)}`}</span>
            <button
              type="button"
              disabled={next === null}
              onClick={() => {
                if (next !== null) {
                  show({ starts: [...query.starts, next] });
                }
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
  readonly onCreate: (id: string, settings: BucketSettings) => Promise<string | null>;
}

function NewBucketForm({ onCreate }: NewBucketFormProps) {
  const [id, setId] = useState('');
  const [text, setText] = useState<SettingsText>(emptySettingsText);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseSettings(text);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    const failure = await onCreate(id, parsed.settings);
    setError(failure);
    if (failure === null) {
      setId('');
      setText(emptySettingsText);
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
      <SettingsFields text={text} onChange={setText} />
      {error !== null && <p role="alert">{error}</p>}
      <button type="submit">Create bucket</button>
    </form>
  );
}
