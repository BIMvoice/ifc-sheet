/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where Reload the IFC model reads the file from (#990). One click on Reload re-reads the file the model was opened
 * from: through the handle the model carries, else the handle kept for a file of that name from an earlier session
 * (`model-handle-store.ts`), asking the browser's permission again when the click needs it. When that cannot be done the
 * answer says why, in one of five reasons, and the caller says it and opens the picker with the old name shown.
 */

import { supportsFileSystemAccess, readHandle } from './file-system-access';
import { recallModelHandle } from './model-handle-store';

/** Why the file is asked for again: this browser cannot read a file again; no handle was kept; permission refused; the file is gone; it cannot be read. */
export type ReloadAskReason = 'unsupported' | 'unknown' | 'denied' | 'gone' | 'unreadable';

export type ReloadSource =
  | { ok: true; file: File; handle: FileSystemFileHandle }
  | { ok: false; why: ReloadAskReason; name: string; detail?: string; startIn?: FileSystemFileHandle };

export interface ReloadSourceDeps {
  supported: () => boolean;
  recall: (name: string) => Promise<{ handle: FileSystemFileHandle } | null>;
  read: typeof readHandle;
}

const DEFAULT_DEPS: ReloadSourceDeps = { supported: supportsFileSystemAccess, recall: recallModelHandle, read: readHandle };

/** The file the loaded model came from, read again now; or why it has to be chosen again. Call it inside the click. */
export async function reloadSource(
  model: { name: string; sourceFile?: { name: string }; sourceHandle?: FileSystemFileHandle },
  deps: ReloadSourceDeps = DEFAULT_DEPS,
): Promise<ReloadSource> {
  // The name the file has on disk: the model's display name can be renamed.
  const name = model.sourceFile?.name ?? model.name;
  if (!deps.supported()) return { ok: false, why: 'unsupported', name };
  const handle = model.sourceHandle ?? (await deps.recall(name))?.handle;
  if (!handle) return { ok: false, why: 'unknown', name };
  const read = await deps.read(handle);
  if (read.ok) return { ok: true, file: read.file, handle };
  return { ok: false, why: read.why, name, detail: read.detail, startIn: handle };
}
