/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Setting the width a text wraps in (#978), from the properties panel and from a double-click on its width handle: one undo step
 * each, the left edge of the text's box kept where it is (`textWithWidth`).
 */

import { useProjectStore } from '@/project/project-store';
import { textWithWidth } from './annotation';
import { editDrafts } from './draft-store';
import { gripAt, type Grip } from './grips';
import type { Pt } from './types';

/** Wrap text `id` in `width` drawing units, or take its width off (`undefined`). Nothing happens when it is already so. */
export function setTextWidth(id: string, width: number | undefined): void {
  const d = useProjectStore.getState().drafts.find((x) => x.id === id);
  if (d?.shape.type !== 'text' || d.shape.width === width) return;
  editDrafts({ update: new Map([[id, textWithWidth(d.shape, width)]]) });
}

/** A double-click at `p`: on a text's width handle it takes the width off and says so (true); anywhere else it is not for this (false). */
export function dropWidthAt(grips: readonly Grip[], p: Pt, tolerance: number): boolean {
  const grip = gripAt(grips, p, tolerance);
  if (grip?.key !== 'width') return false;
  setTextWidth(grip.id, undefined);
  return true;
}
