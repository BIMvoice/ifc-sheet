/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A plan's room tags off the lines that run across its rooms: the dashed ones (a roof's outline) and the cut lines of the sections,
 * which a sheet draws and no drawing holds. They are no reason to cut a tag down or put it outside its room, so they are looked at
 * last: a tag one of them strikes through goes to the deepest place in its room clear of them and of everything else, as it is or on
 * more lines, else it stays. A tag none strikes is not moved. Pure.
 */

import type { DraftEntity, Pt } from '../draft-types.js';
import { growRect, rectAround, rectInsideRing, rectsOverlap, ringBounds, type Rect } from '../labels/label-geometry.js';
import type { LabelExtras } from '../labels/label-extras.js';
import { RectIndex } from '../labels/rect-index.js';
import type { PlacedRoomTag } from './room-fit.js';
import type { TagForm } from './room-narrow.js';
import { linesThrough, type OutsideScene } from './room-outside.js';
import { roomLabelPoint } from './room-point.js';

export interface OffLinesScene {
  lines: OutsideScene['lines'];
  /** The clear space a room tag keeps, drawing units. */
  clear: number;
  /** The boxes a room tag keeps clear of besides the other room tags: the annotations, symbols and marks. */
  obstacles: readonly Rect[];
  /** Everything the view draws. */
  drawn: RectIndex<readonly Pt[]>;
  /** The box a tag's text is drawn in. */
  textRect: (draft: DraftEntity) => Rect;
  overCut: (draft: DraftEntity) => boolean;
  /** The forms of a tag to try, the one it has first; upright ones are not taken on a plan. */
  forms: (tag: PlacedRoomTag) => readonly TagForm[];
  draft: (tag: PlacedRoomTag, extras: LabelExtras, centre: Pt) => DraftEntity | null;
}

/** The stretches of `lines` through `room` as boxes at most `step` long: a slanted line's own box would close off half a room. */
function lineBoxes(lines: OutsideScene['lines'], room: Rect, step: number): Rect[] {
  return lines.flatMap(({ a, b }) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    const at = (i: number): Pt => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
    return Array.from({ length: n }, (_, i): Rect => {
      const p = at(i), q = at(i + 1);
      // A hair wide: a level line's box has no height, and a box with none overlaps nothing.
      return growRect({ x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y) }, 1e-4);
    }).filter((r) => rectsOverlap(r, room));
  });
}

/** `tags` with each one a line strikes through moved clear of the lines where its room has such a place; how many were moved. */
export function moveOffLines(tags: PlacedRoomTag[], scene: OffLinesScene): number {
  const { lines, clear, drawn } = scene;
  if (lines.length === 0) return 0;
  let index: RectIndex | undefined, moved = 0;
  // A line that all but touches the text counts.
  const struck = (d: DraftEntity): boolean => linesThrough(growRect(scene.textRect(d), clear / 2), lines) > 0;
  tags.forEach((tag, i) => {
    if (tag.tip || !struck(tag.draft)) return;
    if (!index) {
      index = new RectIndex(1);
      for (const r of scene.obstacles) index.add(r);
    }
    const room = ringBounds(tag.shown), box = rectAround(tag.centre, tag.w, tag.h);
    const others = tags.flatMap((o, j) => (j === i ? [] : [scene.textRect(o.draft)]));
    const rects = [...lineBoxes(lines, room, Math.max(tag.h / 2, 0.05)), ...others.filter((r) => rectsOverlap(r, room))];
    // What lies under the whole tag as it stands (a floor finish, a slab) is a surface it may stay on, not a thing to clear.
    const rings: (readonly Pt[])[] = [];
    drawn.query(room, (_, ring) => { if (!rectInsideRing(box, ring)) rings.push(ring); return false; });
    for (const space of [clear, clear / 2]) for (const form of scene.forms(tag)) {
      if (form.turned) continue;
      const spot = roomLabelPoint(tag.shown, form.w, form.h, { rects, rings, rectIndex: index }, space);
      if (!spot.fits) continue;
      const extras: LabelExtras = form.reflow ? { ...tag.extras, reflow: form.reflow } : tag.extras;
      const draft = scene.draft(tag, extras, spot.centre);
      if (!draft || struck(draft) || scene.overCut(draft) || others.some((r) => rectsOverlap(scene.textRect(draft), r))) continue;
      tags[i] = { ...tag, extras, centre: spot.centre, w: form.w, h: form.h, draft: { ...draft, id: tag.draft.id }, over: false, fits: true };
      moved++;
      return;
    }
  });
  return moved;
}
