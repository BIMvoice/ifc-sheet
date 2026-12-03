/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Where a dragged grip goes (`useDraftingPointer`): onto a dimension line near it, and held square from the right point under the ortho lock. */

import { alignDraggedGrip } from '@/drafting/dimension-align';
import type { Grip } from '@/drafting/grips';
import { baseDraftSettings } from '@/drafting/session';
import type { Pt } from '@/drafting/types';
import { useProjectStore } from '@/project/project-store';

/** A dimension line dragged near another dimension line goes onto it, unless the toggle is off (`dimAlign`). */
export function alignedDragPoint(grip: Grip, p: Pt): Pt {
  return baseDraftSettings().dimAlign ? alignDraggedGrip(useProjectStore.getState().drafts, grip.id, grip.key, p).at : p;
}

/** Where the ortho lock measures a dragged grip from: the fixed end of a line (a section mark's end must stay straight, #650), else the grip's own start. */
export function orthoPivot(grip: Grip): Pt {
  const shape = useProjectStore.getState().drafts.find((d) => d.id === grip.id)?.shape;
  if (shape?.type === 'line' || shape?.type === 'axis') {
    if (grip.key === 'a') return shape.b;
    if (grip.key === 'b') return shape.a;
  }
  return grip.at;
}
