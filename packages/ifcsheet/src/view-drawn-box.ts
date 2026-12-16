/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where a viewport's drawing really is on the paper, not the room the layout made for it. The room (`viewportRoom`) is estimated from the
 * model's extent, so a plan of a storey that holds little, or a model with an outbuilding far off, draws small inside a large frame. A view's
 * title stands under what is drawn (`viewTitleLayout`), left with it, so it reads as that drawing's title and not as the frame's. The app's
 * sheet and the engine's PDF and DXF both measure it here.
 */

import type { Drawing2D, Point2D } from '@ifc-lite/drawing-2d';
import type { Rect } from './sheet-frame.js';

/** The part of `box` the drawing's cut faces and lines (visible and hidden, as both are printed) fill, paper mm, with `extra` (runs already on the paper, such as door and window symbols) as printed; null when nothing is drawn inside `box`. */
export function drawnPaperBox(
  drawing: Pick<Drawing2D, 'cutPolygons' | 'lines'>, at: (p: Point2D) => Point2D, box: Rect, extra: readonly (readonly Point2D[])[] = [],
): Rect | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (x: number, y: number): void => {
    if (Number.isFinite(x + y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  };
  // The drawing is cut off at the box: a segment wholly to one side of it shows nothing, one that crosses it shows up to the frame.
  const [bx1, by1] = [box.x + box.w, box.y + box.h];
  const segment = (a: Point2D, b: Point2D): void => {
    if ((a.x < box.x && b.x < box.x) || (a.x > bx1 && b.x > bx1) || (a.y < box.y && b.y < box.y) || (a.y > by1 && b.y > by1)) return;
    for (const p of [a, b]) grow(Math.min(Math.max(p.x, box.x), bx1), Math.min(Math.max(p.y, box.y), by1));
  };
  for (const { polygon } of drawing.cutPolygons) {
    const ring = polygon.outer.map(at);
    ring.forEach((p, i) => segment(p, ring[(i + 1) % ring.length]));
  }
  // Hidden lines are printed too, dashed: an elevation's foundation and basement below its ground line (#557). Its title stands under them, not on them.
  for (const { line } of drawing.lines) segment(at(line.start), at(line.end));
  // A symbol drawn whole, as a door that opens out of the building, is as printed, past the box too.
  for (const run of extra) for (const p of run) grow(p.x, p.y);
  return x1 >= x0 && y1 >= y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
