/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The file handle a model was opened with, kept in this browser's IndexedDB so that Reload the IFC model can read the
 * same file again, also in a later session (#990). A handle is a reference the browser keeps to a file; it holds no path
 * the page can read, and nothing here leaves the browser. The record is the file name, its size when it was opened and
 * the handle, filed under the IfcProject GlobalId and the lower-case name, so two projects whose files share a name (the browser gives no folder) keep two handles; a file with no GlobalId is filed under its name and size.
 *
 * Browser storage that fails (private window, quota, blocked database) is said once on the console and the answer is
 * "no handle": opening and reloading carry on as they did without this store.
 */

const DB_NAME = 'ifcsheet-model-handles';
const STORE = 'handles';
const VERSION = 2; // 2: filed by project and name; the version 1 entries (by name alone) are dropped
/** The oldest records go first; a person opens a handful of models, not thousands. */
const MAX_RECORDS = 30;

export interface StoredModelHandle {
  name: string;
  size: number;
  savedAt: number;
  handle: FileSystemFileHandle;
}

let lastStamp = 0;
/** Strictly increasing, so two files opened in the same millisecond keep their order. */
const stamp = (): number => (lastStamp = Math.max(Date.now(), lastStamp + 1));

/** Which file a handle is for: the IfcProject GlobalId and the name, else (no GlobalId: GLB, compressed IFC) the name and the size. */
export interface ModelIdentity { name: string; size: number; guid: string | null }
const keyOf = ({ name, size, guid }: ModelIdentity): string => (guid ? `${guid}|` : `size:${size}|`) + name.toLowerCase();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is not available')); return; }
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      if (req.result.objectStoreNames.contains(STORE)) req.result.deleteObjectStore(STORE);
      req.result.createObjectStore(STORE, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    // `blocked` fires in addition to success or error; reject so nobody waits on another tab.
    req.onblocked = () => reject(new Error('IndexedDB open blocked by another tab'));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/** Keep `handle` for the file named like it, replacing an earlier one of that name. Never throws. */
export async function rememberModelHandle(handle: FileSystemFileHandle, file: ModelIdentity): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.put({ key: keyOf(file), name: file.name, size: file.size, savedAt: stamp(), handle });
    const all = (await request(store.getAll())) as Array<{ key: string; savedAt: number }>;
    for (const old of all.sort((a, b) => b.savedAt - a.savedAt).slice(MAX_RECORDS)) store.delete(old.key);
    await done(tx);
  } catch (err) {
    console.warn('[ifcsheet] the file handle of a model could not be kept for the next session', err);
  } finally {
    db?.close();
  }
}

/** The handle kept for a file of this name, or null when none is kept or the store cannot be read. Never throws. */
export async function recallModelHandle(identity: ModelIdentity): Promise<StoredModelHandle | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const row = await request(db.transaction(STORE, 'readonly').objectStore(STORE).get(keyOf(identity))) as StoredModelHandle | undefined;
    return row?.handle ? { name: row.name, size: row.size, savedAt: row.savedAt, handle: row.handle } : null;
  } catch (err) {
    console.warn('[ifcsheet] the kept file handles could not be read', err);
    return null;
  } finally {
    db?.close();
  }
}

/** Drop the handle kept for this name (the file is gone for good). Never throws. */
export async function forgetModelHandle(identity: ModelIdentity): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(keyOf(identity));
    await done(tx);
  } catch (err) {
    console.warn('[ifcsheet] a kept file handle could not be dropped', err);
  } finally {
    db?.close();
  }
}
