/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A file handle for tests (#990): a file on a "disk" that a test can change, move or take away, and a permission that
 * is granted, asks, or is refused. A real handle is structured-cloneable, so IndexedDB keeps it; the fake is not, so
 * `keepHandlesInFakeIndexedDb` lets fake-indexeddb keep handle objects as they are (the Chromium run proves the real thing).
 */

export interface FakeDisk {
  bytes: Uint8Array | string;
  /** Set to make the file unreachable: a NotFoundError (moved, renamed, deleted) by default. */
  error?: DOMException | null;
}

export interface FakeHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  queryPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
  /** How often the permission prompt was shown. */
  prompts: number;
  /** What the permission is now; the prompt moves `prompt` to `answer`. */
  permission: PermissionState;
  answer: PermissionState;
}

export function fakeHandle(name: string, disk: FakeDisk, permission: PermissionState = 'granted', answer: PermissionState = 'granted'): FakeHandle {
  const handle: FakeHandle = {
    kind: 'file',
    name,
    prompts: 0,
    permission,
    answer,
    async getFile() {
      if (disk.error) throw disk.error;
      return new File([disk.bytes as BlobPart], name, { type: 'application/ifc' });
    },
    async queryPermission() { return handle.permission; },
    async requestPermission() {
      handle.prompts += 1;
      handle.permission = handle.answer;
      return handle.permission;
    },
  };
  return handle;
}

export const asHandle = (h: FakeHandle): FileSystemFileHandle => h as unknown as FileSystemFileHandle;

const isHandle = (v: unknown): boolean => typeof v === 'object' && v !== null && typeof (v as { getFile?: unknown }).getFile === 'function';

function cloneKeepingHandles(value: unknown, native: (v: unknown) => unknown): unknown {
  if (isHandle(value)) return value;
  if (Array.isArray(value)) return value.map((v) => cloneKeepingHandles(v, native));
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cloneKeepingHandles(v, native)]));
  }
  return native(value);
}

/** Install the handle-keeping clone; returns the function that puts the real one back. */
export function keepHandlesInFakeIndexedDb(): () => void {
  const native = globalThis.structuredClone.bind(globalThis);
  globalThis.structuredClone = ((v: unknown) => cloneKeepingHandles(v, native)) as typeof structuredClone;
  return () => { globalThis.structuredClone = native as typeof structuredClone; };
}
