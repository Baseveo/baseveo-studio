/**
 * Calls of the scripts that Studio saves in the project's database, under /meta/v1/studio.
 * @module
 */
import { z } from 'zod';

import { ApiError, errorMessage, parseAnswer, type SendOptions } from './client';

const folderSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Null for a folder at the top. */
  parent_id: z.string().nullable(),
});

const scriptSummarySchema = z.object({
  id: z.string(),
  /** Null for a script outside any folder. */
  folder_id: z.string().nullable(),
  name: z.string(),
  favorite: z.boolean(),
});

const savedScriptSchema = scriptSummarySchema.extend({ content: z.string() });

/** A folder of saved scripts. */
export type ScriptFolder = z.infer<typeof folderSchema>;
/** A saved script without its text, as lists give it. */
export type ScriptSummary = z.infer<typeof scriptSummarySchema>;
/** A saved script. */
export type SavedScript = z.infer<typeof savedScriptSchema>;

/** What to change in a script; what is left out stays as it is. */
export type ScriptChange = Partial<Omit<SavedScript, 'id'>>;
/** What to change in a folder; what is left out stays as it is. */
export type FolderChange = Partial<Omit<ScriptFolder, 'id'>>;

/** Calls of the saved scripts. */
export interface SavedScriptsApi {
  listFolders(): Promise<ScriptFolder[]>;
  createFolder(name: string, parentId: string | null): Promise<ScriptFolder>;
  updateFolder(id: string, change: FolderChange): Promise<void>;
  /** Refused when the folder is not empty. */
  deleteFolder(id: string): Promise<void>;
  listScripts(): Promise<ScriptSummary[]>;
  readScript(id: string): Promise<SavedScript>;
  createScript(name: string, folderId: string | null, content: string): Promise<SavedScript>;
  updateScript(id: string, change: ScriptChange): Promise<void>;
  deleteScript(id: string): Promise<void>;
}

type Send = (method: string, path: string, options?: SendOptions) => Promise<Response>;

/** Creates the calls; send throws for an error status. */
export function createSavedScriptsApi(send: Send): SavedScriptsApi {
  const folders = '/meta/v1/studio/folders';
  const scripts = '/meta/v1/studio/scripts';
  const one = (root: string, id: string) => `${root}/${encodeURIComponent(id)}`;
  const json = (body: unknown) => ({ payload: { json: body } });

  return {
    async listFolders() {
      const answer = await send('GET', folders);
      return (await parseAnswer(answer, z.object({ folders: z.array(folderSchema) }))).folders;
    },
    async createFolder(name, parentId) {
      const answer = await send('POST', folders, json({ name, parent_id: parentId }));
      return parseAnswer(answer, folderSchema);
    },
    async updateFolder(id, change) {
      await send('PATCH', one(folders, id), json(change));
    },
    async deleteFolder(id) {
      await send('DELETE', one(folders, id));
    },
    async listScripts() {
      const answer = await send('GET', scripts);
      return (await parseAnswer(answer, z.object({ scripts: z.array(scriptSummarySchema) })))
        .scripts;
    },
    async readScript(id) {
      return parseAnswer(await send('GET', one(scripts, id)), savedScriptSchema);
    },
    async createScript(name, folderId, content) {
      const body = { name, folder_id: folderId, content };
      return parseAnswer(await send('POST', scripts, json(body)), savedScriptSchema);
    },
    async updateScript(id, change) {
      await send('PATCH', one(scripts, id), json(change));
    },
    async deleteScript(id) {
      await send('DELETE', one(scripts, id));
    },
  };
}

/** Whether error says that a script is no longer saved, deleted from another browser perhaps. */
export function isMissingScript(error: unknown): boolean {
  return error instanceof ApiError && error.reason === 'unknown_script';
}

/** Text to show for an error of these calls: a sentence. */
export function savedScriptsError(error: unknown): string {
  if (error instanceof ApiError && error.status === 404 && error.reason === undefined) {
    return 'The stack of this project does not save scripts yet: upgrade it.';
  }
  const message = errorMessage(error);
  return `${message.charAt(0).toUpperCase()}${message.slice(1)}${/[.!?]$/.test(message) ? '' : '.'}`;
}
