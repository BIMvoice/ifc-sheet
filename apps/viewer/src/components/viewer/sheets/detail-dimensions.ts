/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A detail's crop stops its drawing, not its dimensions: a chain through the layers of a wall the crop cuts stands beyond the crop's
 * edge (`dimall/detail-plan.ts` in the engine), and the sheet prints it whole, as the engine's sheet does (`sheet-annotations.ts`).
 */

import type { DraftEntity } from '@/drafting/types';

type Pt = { x: number; y: number };

/** Whether the sheet prints `e` past the crop of `view`: a dimension on a detail. */
export const printsPastCrop = (view: { detail?: unknown } | undefined, e: DraftEntity): boolean => view?.detail !== undefined && e.shape.type === 'dimension';

/** The boxes (drawing space) of a detail's dimensions, which the viewport's title keeps clear of where they stand past the crop. */
export function pastCropBoxes(view: { detail?: unknown } | undefined, drafts: readonly DraftEntity[]): { min: Pt; max: Pt }[] {
  return drafts.flatMap((e) => {
    if (!printsPastCrop(view, e) || e.shape.type !== 'dimension') return [];
    const s = e.shape;
    const pts = [s.a, s.b, s.at, ...(s.textAt ? [s.textAt] : [])];
    return [{ min: { x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)) }, max: { x: Math.max(...pts.map((p) => p.x)), y: Math.max(...pts.map((p) => p.y)) } }];
  });
}
