/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How a section's room tag stands in its own room when it has no clear place there as it is: broken onto more lines, else turned
 * upright (read from the right, as in a lift shaft), else turned on one line. The first with a place clear of the lines the
 * drawing shows is taken. With none, `narrowTagLeast` gives the one inside the room over the fewest lines, a level one before an
 * upright one. Pure.
 */

import type { Pt } from '../draft-types.js';
import type { ReflowMode } from '../labels/label-reflow.js';
import type { Rect } from '../labels/label-geometry.js';
import type { RectIndex } from '../labels/rect-index.js';
import { roomLabelPoint, type RoomObstacles } from './room-point.js';
import { roomLabelPointLeast } from './room-point-least.js';

export interface TagForm {
  reflow?: ReflowMode;
  /** The text runs upward. */
  turned?: true;
  /** The box it fills on the drawing. */
  w: number;
  h: number;
}

/** The forms of a tag, the one it has first; `sizeOf` measures its text laid out as `reflow` says, level. */
export function tagForms(sizeOf: (reflow?: ReflowMode) => { w: number; h: number } | null): TagForm[] {
  const asIs = sizeOf(), narrow = sizeOf('narrow'), line = sizeOf('one-line');
  return [
    ...(asIs ? [{ ...asIs }] : []),
    ...(narrow && asIs && narrow.w < asIs.w ? [{ reflow: 'narrow' as const, ...narrow }] : []),
    ...(asIs ? [{ turned: true as const, w: asIs.h, h: asIs.w }] : []),
    ...(line && asIs && line.h < asIs.h ? [{ reflow: 'one-line' as const, turned: true as const, w: line.h, h: line.w }] : []),
  ];
}

export interface FormPlace {
  form: TagForm;
  centre: Pt;
}

/**
 * The first form with a place inside the room clear of everything in `avoid`: the level ones off the doors and windows seen in the
 * room (`openings`, whose own marks go in them), then anywhere, then at half the clear space; then the upright ones the same way.
 */
export function narrowTagPlace(ring: readonly Pt[], forms: readonly TagForm[], avoid: RoomObstacles, openings: readonly (readonly Pt[])[], clear: number): FormPlace | null {
  const off = { ...avoid, rings: [...avoid.rings, ...openings] };
  for (const turned of [undefined, true]) {
    for (const [scene, space] of [[off, clear], [avoid, clear], [off, clear / 2], [avoid, clear / 2]] as const) {
      for (const form of forms) {
        if (form.turned !== turned) continue;
        const spot = roomLabelPoint(ring, form.w, form.h, scene, space);
        if (spot.fits) return { form, centre: spot.centre };
      }
    }
  }
  return null;
}

/** The form inside the room over the fewest of `lines`: level when one fits, else upright; ties to the earlier form. */
export function narrowTagLeast(ring: readonly Pt[], forms: readonly TagForm[], lines: readonly Rect[], annotations: RectIndex): FormPlace | null {
  for (const turned of [undefined, true]) {
    let best: (FormPlace & { over: number }) | null = null;
    for (const form of forms.filter((f) => f.turned === turned)) {
      const least = roomLabelPointLeast(ring, form.w, form.h, lines, annotations);
      if (least && (!best || least.over < best.over)) best = { form, centre: least.centre, over: least.over };
    }
    if (best) return { form: best.form, centre: best.centre };
  }
  return null;
}
