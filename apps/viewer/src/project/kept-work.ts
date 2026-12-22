/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether this browser holds a project autosaved on an earlier visit. A project is autosaved under its models
 * (`autosaveKey`) and comes back when the same IFC is opened; until then nothing showed that it existed, so the
 * start page after a reload looked like work lost. The start page asks here, and says so.
 */

import { AUTOSAVE_PREFIX, safeStorage } from './project-saved';

export function hasKeptWork(storage: Pick<Storage, 'length' | 'key'> | undefined = safeStorage()): boolean {
  if (!storage) return false;
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      // The bare prefix is the slot of no model at all: not a project anybody can reopen.
      if (key && key.startsWith(AUTOSAVE_PREFIX) && key.length > AUTOSAVE_PREFIX.length) return true;
    }
  } catch (err) {
    console.warn('[project] could not look for kept work', err);
  }
  return false;
}
