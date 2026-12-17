/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The drafting session's switches (ortho, snap) and the selection setter: they only write the session's store. Re-exported by `session.ts`. */

import { useDraftingSession } from './session';

export function toggleOrtho(): void { useDraftingSession.setState({ ortho: !useDraftingSession.getState().ortho }); }

/** The view reports Ctrl going down or up (key and pointer events). */
export function setOrthoHeld(held: boolean): void {
  if (useDraftingSession.getState().orthoHeld !== held) useDraftingSession.setState({ orthoHeld: held });
}

export function toggleSnap(): void { useDraftingSession.setState({ snap: !useDraftingSession.getState().snap }); }

export function setDraftSelection(ids: ReadonlySet<string>): void { useDraftingSession.setState({ selection: ids }); }
