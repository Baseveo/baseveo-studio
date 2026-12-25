import { ChevronDown, ChevronRight, Ellipsis, FileCode2, FolderPlus, Star } from 'lucide-react';
import { useState, type DragEvent } from 'react';

import type { ApiClient } from '../api/client';
import { savedScriptsError, type ScriptFolder, type ScriptSummary } from '../api/savedScripts';
import { ConfirmDialog } from './ConfirmDialog';
import { Menu } from './Menu';
import { PlaceDialog } from './PlaceDialog';
import { destinations, type FolderNode, type ScriptTree } from './scriptTree';
import type { SavedScripts } from './useSavedScripts';

interface ScriptPanelProps {
  readonly client: ApiClient;
  readonly saved: SavedScripts;
  /** The saved script on screen, or null. */
  readonly shownId: string | null;
  readonly onOpen: (script: ScriptSummary) => void;
  /** Hears that a script is no longer saved. */
  readonly onDeleted: (id: string) => void;
}

/** A script or a folder. */
type Item =
  | { readonly kind: 'script'; readonly script: ScriptSummary }
  | { readonly kind: 'folder'; readonly folder: ScriptFolder };

/** What the user is asked. */
type Question =
  | { readonly ask: 'rename' | 'move' | 'delete'; readonly item: Item }
  | { readonly ask: 'new-folder'; readonly parentId: string | null };

const nameOf = (item: Item) => (item.kind === 'script' ? item.script.name : item.folder.name);
const idOf = (item: Item) => (item.kind === 'script' ? item.script.id : item.folder.id);
const placeOf = (item: Item) =>
  item.kind === 'script' ? item.script.folder_id : item.folder.parent_id;

const itemActions = [
  { value: 'rename', label: 'Rename…' },
  { value: 'move', label: 'Move to…' },
  { value: 'delete', label: 'Delete…' },
] as const;

/** The saved scripts: favorites, then the folders and what they hold. */
export function ScriptPanel({ client, saved, shownId, onOpen, onDeleted }: ScriptPanelProps) {
  const [question, setQuestion] = useState<Question | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [dragged, setDragged] = useState<Item | null>(null);
  const api = client.savedScripts;
  const favorites = saved.scripts.filter((script) => script.favorite);

  /** Does work, reads the lists again, and says beside them what went wrong. */
  async function perform(work: () => Promise<unknown>) {
    setError(null);
    try {
      await work();
    } catch (caught) {
      setError(savedScriptsError(caught));
    }
    await saved.reload();
  }

  function update(item: Item, name: string | undefined, folderId: string | null | undefined) {
    const named = name === undefined ? {} : { name };
    return item.kind === 'script'
      ? api.updateScript(item.script.id, {
          ...named,
          ...(folderId === undefined ? {} : { folder_id: folderId }),
        })
      : api.updateFolder(item.folder.id, {
          ...named,
          ...(folderId === undefined ? {} : { parent_id: folderId }),
        });
  }

  async function remove(item: Item) {
    setQuestion(null);
    await perform(async () => {
      if (item.kind === 'folder') {
        await api.deleteFolder(item.folder.id);
      } else {
        await api.deleteScript(item.script.id);
        onDeleted(item.script.id);
      }
    });
  }

  /** Whether what is dragged can go to a folder: not where it is, nor into itself. */
  function accepts(folderId: string | null): boolean {
    return (
      dragged !== null &&
      placeOf(dragged) !== folderId &&
      destinations(saved.tree, dragged.kind === 'folder' ? dragged.folder.id : null).some(
        ({ id }) => id === folderId,
      )
    );
  }

  const dropOn = (folderId: string | null) => ({
    onDragOver: (event: DragEvent) => {
      event.stopPropagation();
      if (accepts(folderId)) {
        event.preventDefault();
      }
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (dragged !== null && accepts(folderId)) {
        void perform(() => update(dragged, undefined, folderId));
      }
      setDragged(null);
    },
  });
  const dragOf = (item: Item) => ({
    draggable: true,
    onDragStart: (event: DragEvent) => {
      event.stopPropagation();
      setDragged(item);
    },
    onDragEnd: () => {
      setDragged(null);
    },
  });

  function scriptRow(script: ScriptSummary) {
    const item: Item = { kind: 'script', script };
    return (
      <li key={script.id} {...dragOf(item)}>
        <div className="script-row">
          <button
            type="button"
            title={script.name}
            aria-current={script.id === shownId ? 'true' : undefined}
            onClick={() => {
              onOpen(script);
            }}
          >
            <FileCode2 size={14} aria-hidden="true" />
            {script.name}
          </button>
          <Menu
            label={`Actions of ${script.name}`}
            icon={<Ellipsis size={14} aria-hidden="true" />}
            items={[
              {
                value: 'favorite',
                label: script.favorite ? 'Remove from favorites' : 'Add to favorites',
              },
              ...itemActions,
            ]}
            onChoose={(action) => {
              if (action === 'favorite') {
                void perform(() => api.updateScript(script.id, { favorite: !script.favorite }));
              } else {
                setQuestion({ ask: action, item });
              }
            }}
          />
        </div>
      </li>
    );
  }

  function folderRow(node: FolderNode) {
    const { folder } = node;
    const item: Item = { kind: 'folder', folder };
    const open = !closed.has(folder.id);
    return (
      <li key={folder.id} {...dragOf(item)} {...dropOn(folder.id)}>
        <div className="script-row">
          <button
            type="button"
            title={folder.name}
            aria-expanded={open}
            onClick={() => {
              const next = new Set(closed);
              if (open) {
                next.add(folder.id);
              } else {
                next.delete(folder.id);
              }
              setClosed(next);
            }}
          >
            {open ? (
              <ChevronDown size={14} aria-hidden="true" />
            ) : (
              <ChevronRight size={14} aria-hidden="true" />
            )}
            {folder.name}
          </button>
          <Menu
            label={`Actions of folder ${folder.name}`}
            icon={<Ellipsis size={14} aria-hidden="true" />}
            items={[{ value: 'new-folder', label: 'New folder inside…' }, ...itemActions]}
            onChoose={(action) => {
              setQuestion(
                action === 'new-folder'
                  ? { ask: action, parentId: folder.id }
                  : { ask: action, item },
              );
            }}
          />
        </div>
        {open && contents(node)}
      </li>
    );
  }

  function contents(tree: ScriptTree) {
    return (
      <ul>
        {tree.folders.map(folderRow)}
        {tree.scripts.map(scriptRow)}
      </ul>
    );
  }

  return (
    <>
      {favorites.length > 0 && (
        <section aria-label="Favorites">
          <h2>
            <Star size={14} aria-hidden="true" /> Favorites
          </h2>
          <ul>{favorites.map(scriptRow)}</ul>
        </section>
      )}
      <section aria-label="Saved scripts" {...dropOn(null)}>
        <header>
          <h2>Scripts</h2>
          <button
            type="button"
            aria-label="New folder"
            title="New folder"
            disabled={!saved.loaded}
            onClick={() => {
              setQuestion({ ask: 'new-folder', parentId: null });
            }}
          >
            <FolderPlus size={15} aria-hidden="true" />
          </button>
        </header>
        {saved.error !== null && <p role="alert">{saved.error}</p>}
        {error !== null && <p role="alert">{error}</p>}
        {saved.loaded && saved.tree.folders.length + saved.tree.scripts.length === 0 && (
          <p className="muted">Save a script to find it here from any browser.</p>
        )}
        {contents(saved.tree)}
      </section>
      {question?.ask === 'new-folder' && (
        <PlaceDialog
          title="New folder"
          action="Create"
          fields="both"
          initial={{ name: '', folderId: question.parentId }}
          destinations={destinations(saved.tree)}
          onSubmit={async ({ name, folderId }) => {
            await api.createFolder(name, folderId);
            setQuestion(null);
            await saved.reload();
          }}
          onClose={() => {
            setQuestion(null);
          }}
        />
      )}
      {(question?.ask === 'rename' || question?.ask === 'move') && (
        <PlaceDialog
          title={`${question.ask === 'rename' ? 'Rename' : 'Move'} ${nameOf(question.item)}`}
          action={question.ask === 'rename' ? 'Rename' : 'Move'}
          fields={question.ask === 'rename' ? 'name' : 'folder'}
          initial={{ name: nameOf(question.item), folderId: placeOf(question.item) }}
          destinations={destinations(
            saved.tree,
            question.item.kind === 'folder' ? idOf(question.item) : null,
          )}
          onSubmit={async ({ name, folderId }) => {
            await (question.ask === 'rename'
              ? update(question.item, name, undefined)
              : update(question.item, undefined, folderId));
            setQuestion(null);
            await saved.reload();
          }}
          onClose={() => {
            setQuestion(null);
          }}
        />
      )}
      {question?.ask === 'delete' && (
        <ConfirmDialog
          label={`Delete ${nameOf(question.item)}`}
          confirm="Delete"
          refuse="Keep it"
          onConfirm={() => void remove(question.item)}
          onRefuse={() => {
            setQuestion(null);
          }}
        >
          <p>
            {question.item.kind === 'script'
              ? `Delete the script ${nameOf(question.item)} for everyone who uses this project?`
              : `Delete the folder ${nameOf(question.item)}? It must be empty.`}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
