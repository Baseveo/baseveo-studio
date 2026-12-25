/**
 * The tree of the saved scripts, from the flat lists of the meta service.
 * @module
 */
import type { ScriptFolder, ScriptSummary } from '../api/savedScripts';

/** A folder with what it holds. */
export interface FolderNode {
  readonly folder: ScriptFolder;
  readonly folders: readonly FolderNode[];
  readonly scripts: readonly ScriptSummary[];
}

/** What is at the top, outside any folder. */
export type ScriptTree = Omit<FolderNode, 'folder'>;

/** A folder something can go to, null for the top, with the names of those it is in. */
export interface Destination {
  readonly id: string | null;
  readonly path: string;
}

/**
 * Builds the tree. The two lists are read one after the other: what is in a folder that is not
 * listed, or no longer, shows at the top rather than nowhere.
 */
export function buildTree(
  folders: readonly ScriptFolder[],
  scripts: readonly ScriptSummary[],
): ScriptTree {
  const known = new Set(folders.map((folder) => folder.id));
  const parentOf = (id: string | null) => (id !== null && known.has(id) ? id : null);
  const inside = (parent: string | null): ScriptTree => ({
    folders: folders
      .filter((folder) => parentOf(folder.parent_id) === parent)
      .map((folder) => ({ folder, ...inside(folder.id) })),
    scripts: scripts.filter((script) => parentOf(script.folder_id) === parent),
  });
  return inside(null);
}

/** The places where a script can go, or the folder moved: not into itself, nor into what it holds. */
export function destinations(tree: ScriptTree, moved: string | null = null): Destination[] {
  const list = (nodes: readonly FolderNode[], prefix: string): Destination[] =>
    nodes
      .filter(({ folder }) => folder.id !== moved)
      .flatMap((node) => {
        const path = `${prefix}${node.folder.name}`;
        return [{ id: node.folder.id, path }, ...list(node.folders, `${path} / `)];
      });
  return [{ id: null, path: 'No folder' }, ...list(tree.folders, '')];
}
