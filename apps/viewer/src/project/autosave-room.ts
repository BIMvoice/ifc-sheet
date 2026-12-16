/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Room for the autosave when the browser's storage is full (#1066).
 *
 * Every set of models opened keeps an autosave slot, and a slot is never removed by itself, so a
 * person who opens many models fills the browser's storage for the site (about 5 million characters
 * in Chrome; an annotated FZK set is about 100,000). From then on every write of the slot in front is
 * refused. Room is made by removing the slot of OTHER models that a project file already holds, the
 * oldest first: nothing is lost, because opening that file brings it back. A slot holding work no
 * file holds is never removed, and neither is a kept session (`recovery.ts`), which lives under
 * another prefix.
 */

import { deleteModelState } from './autosave-snapshots';
import { AUTOSAVE_PREFIX } from './project-saved';

export type RoomStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & Partial<Pick<Storage, 'key' | 'length'>>;

/** Whether `err` is the browser saying its storage is full (the name differs between browsers). */
export function isStorageFull(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22);
}

/**
 * Removes the oldest autosave slot, other than `key`, that a project file holds: `heldAt` gives the time it
 * was written when a file holds it, else null. True when one was removed, so the write can be tried again.
 */
export function dropOldestHeldSlot(key: string, storage: RoomStore, heldAt: (slot: string) => number | null): boolean {
  if (typeof storage.key !== 'function' || typeof storage.length !== 'number') return false;
  let oldest: { slot: string; at: number } | null = null;
  for (let i = 0; i < storage.length; i++) {
    const slot = storage.key(i);
    if (!slot || slot === key || !slot.startsWith(AUTOSAVE_PREFIX)) continue;
    const at = heldAt(slot);
    if (at !== null && (!oldest || at < oldest.at)) oldest = { slot, at };
  }
  if (!oldest) return false;
  storage.removeItem(oldest.slot);
  // Its model state is in IndexedDB, outside this quota, but it has no slot to go with any more.
  void deleteModelState(oldest.slot).catch((err) => console.warn('[project] could not remove the model state of a removed autosave', err));
  console.info('[project] the browser storage is full: removed the autosave of other models that a project file holds', oldest.slot);
  return true;
}
