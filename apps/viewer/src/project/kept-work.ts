/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether this browser holds a project autosaved on an earlier visit. A project is autosaved under its models
 * (`autosaveKey`) and comes back when the same IFC is opened; until then nothing showed that it existed, so the
 * start page after a reload looked like work lost. The start page asks here, and says so.
 *
 * A project is kept in one of two slots, and opening the same IFC brings back either: the autosave slot, put back
 * as the project in front, and the recoverable slot (`recovery.ts`), where the autosave of a session that did not
 * end as a page does is moved and from where it is offered back. The session marker and the mark of the last saved
 * file sit beside them and hold no project.
 */

import { AUTOSAVE_PREFIX, safeStorage } from './project-saved';
import { RECOVERABLE_PREFIX } from './recovery';

const KEPT_PREFIXES = [AUTOSAVE_PREFIX, RECOVERABLE_PREFIX] as const;

export function hasKeptWork(storage: Pick<Storage, 'length' | 'key'> | undefined = safeStorage()): boolean {
  if (!storage) return false;
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      // A bare prefix is the slot of no model at all: not a project anybody can reopen.
      if (key && KEPT_PREFIXES.some((prefix) => key.startsWith(prefix) && key.length > prefix.length)) return true;
    }
  } catch (err) {
    console.warn('[project] could not look for kept work', err);
  }
  return false;
}
