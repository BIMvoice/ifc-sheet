/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A hatch made from cut elements follows the model (#988): when a view's drawing is made again (a reloaded model, a changed view),
 * each hatch of that view that recorded its elements (`hatchSourceOf`) takes its loops from the cut faces those elements have now, and
 * for one made from joined elements, of what is joined to them now. One whose elements are none of them cut any more is kept where it
 * was: WHAT IS MISSING lists it once its elements are gone from the model (`check/findings.ts`). A hatch drawn in a closed area of
 * drafted lines, and every hatch saved before, recorded nothing and keeps its loops.
 *
 * Derived from the model, as a tag's place is (`whatchanged/follow.ts`): no undo step.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { hatchSourceOf, hatchSourceParams, rebuildCutHatch, sameLoops, type CutFace } from '@bimvoice/ifcsheet/hatch';
import { useProjectStore } from '@/project/project-store';
import type { DraftEntity } from '../types';
import { cutFacesOfDrawing } from './cut-faces';

/** `drafts` with the hatches of `viewId` that recorded their elements rebuilt over `faces`; the same array when none changed. */
export function followCutHatches(drafts: readonly DraftEntity[], viewId: string, faces: readonly CutFace[]): readonly DraftEntity[] {
  let any = false;
  const next = drafts.map((d) => {
    if (d.viewId !== viewId || d.shape.type !== 'hatch') return d;
    const source = hatchSourceOf(d.params);
    const rebuilt = source ? rebuildCutHatch(source, faces) : null;
    if (!source || !rebuilt) return d;
    const params = { ...d.params, ...hatchSourceParams(rebuilt.source) };
    const sameSource = hatchSourceParams(rebuilt.source)['hatchOf'] === hatchSourceParams(source)['hatchOf'];
    if (sameSource && sameLoops(rebuilt.loops, d.shape.loops)) return d;
    any = true;
    return { ...d, shape: { ...d.shape, loops: rebuilt.loops }, params };
  });
  return any ? next : drafts;
}

/** The view's drawing was made again: its hatches made from cut elements follow it. */
export function followHatchesOnDrawing(viewId: string, drawing: Drawing2D): void {
  const { drafts } = useProjectStore.getState();
  if (!drafts.some((d) => d.viewId === viewId && d.shape.type === 'hatch' && hatchSourceOf(d.params))) return;
  const next = followCutHatches(drafts, viewId, cutFacesOfDrawing(drawing));
  if (next !== drafts) useProjectStore.setState({ drafts: next as typeof drafts, dirty: true });
}
