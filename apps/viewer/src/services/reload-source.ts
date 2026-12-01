/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where Reload the IFC model reads the file from (#990). One click on Reload re-reads the file the model was opened
 * from: through the handle the model carries, else the handle kept for that project and file name from an earlier
 * session (`model-handle-store.ts`), asking the browser's permission again when the click needs it. When that cannot be
 * done the answer says why, in one of six reasons, and the caller says it and opens the picker with the old name shown.
 *
 * The file read is compared with the loaded model BEFORE anything is replaced: an IFC whose IfcProject GlobalId is not
 * the loaded model's is another building (two projects can keep files of one name in two folders), so it is handed
 * back as `otherProject` for the person to decide, never loaded on its own.
 */

import { projectGuidOfStore, scanIfcProjectGuid } from '@/project/model-identity';
import { supportsFileSystemAccess, readHandle } from './file-system-access';
import { recallModelHandle, rememberModelHandle, type ModelIdentity } from './model-handle-store';

/** Why the file is asked for again: no file handles in this browser; none kept; permission refused; file gone; unreadable; or the file is another project. */
export type ReloadAskReason = 'unsupported' | 'unknown' | 'denied' | 'gone' | 'unreadable' | 'otherProject';

export type ReloadSource =
  | { ok: true; file: File; handle: FileSystemFileHandle }
  | { ok: false; why: Exclude<ReloadAskReason, 'otherProject'>; name: string; detail?: string; startIn?: FileSystemFileHandle }
  | { ok: false; why: 'otherProject'; name: string; file: File; handle: FileSystemFileHandle; startIn: FileSystemFileHandle };

export interface ReloadSourceDeps {
  supported: () => boolean;
  recall: (identity: ModelIdentity) => Promise<{ handle: FileSystemFileHandle } | null>;
  read: typeof readHandle;
  /** The IfcProject GlobalId written in a file; null when it has none. */
  scan: (file: File) => Promise<string | null>;
}

const DEFAULT_DEPS: ReloadSourceDeps = { supported: supportsFileSystemAccess, recall: recallModelHandle, read: readHandle, scan: scanIfcProjectGuid };

/** The IfcProject GlobalId of an IFC file by its text; null for any other kind of file, or when it cannot be read. */
async function guidOfFile(file: File, scan: ReloadSourceDeps['scan']): Promise<string | null> {
  if (!/\.ifc$/i.test(file.name)) return null;
  try {
    return await scan(file);
  } catch (err) {
    console.warn('[ifcsheet] the IfcProject GlobalId of a file could not be read', err);
    return null;
  }
}

/** Keep the handle of a file that was opened, filed under its project (when it has one), for Reload in a later session. Never throws. */
export async function keepHandleOfOpenedFile(handle: FileSystemFileHandle, file: File): Promise<void> {
  await rememberModelHandle(handle, { name: file.name, size: file.size, guid: await guidOfFile(file, scanIfcProjectGuid) });
}

type ReloadModelSeen = {
  name: string;
  fileSize: number;
  sourceFile?: { name: string };
  sourceHandle?: FileSystemFileHandle;
  ifcDataStore?: unknown;
};

/** The file the loaded model came from, read again now; or why it has to be chosen again. Call it inside the click. */
export async function reloadSource(model: ReloadModelSeen, deps: ReloadSourceDeps = DEFAULT_DEPS): Promise<ReloadSource> {
  // The name the file has on disk: the model's display name can be renamed.
  const name = model.sourceFile?.name ?? model.name;
  if (!deps.supported()) return { ok: false, why: 'unsupported', name };
  const loadedGuid = projectGuidOfStore(model.ifcDataStore as Parameters<typeof projectGuidOfStore>[0]);
  const handle = model.sourceHandle ?? (await deps.recall({ name, size: model.fileSize, guid: loadedGuid }))?.handle;
  if (!handle) return { ok: false, why: 'unknown', name };
  const read = await deps.read(handle);
  if (!read.ok) return { ok: false, why: read.why, name, detail: read.detail, startIn: handle };
  if (loadedGuid) {
    const fileGuid = await guidOfFile(read.file, deps.scan);
    if (fileGuid && fileGuid !== loadedGuid) return { ok: false, why: 'otherProject', name, file: read.file, handle, startIn: handle };
  }
  return { ok: true, file: read.file, handle };
}
