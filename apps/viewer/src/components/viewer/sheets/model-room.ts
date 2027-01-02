/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The crop of a plan's own linework on its sheet. The viewport's box grows to hold the dimensions and marks round the plan, and
 * with it came the far edge of the site (an annotated ground plan drew lines of the ground beyond the house that the same plan from the command
 * line leaves out). The model is cropped to the room the layout made for it, as the engine's sheet crops it; what is drafted on it is not.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';

type Extent = Pick<Drawing2D['bounds'], 'min' | 'max'>;
export interface PaperRect { x: number; y: number; width: number; height: number }

/** Paper mm left round a side where nothing is cropped, so the outermost line keeps its whole pen. */
const PEN_ROOM_MM = 5;

/** The crop in drawing metres: `inRoom`, the part of `bounds` inside the room, with pen room on the sides where that is all there is. Undefined when nothing reaches past the room. */
export function modelRoom(bounds: Extent, inRoom: Extent, scale: number): Extent | undefined {
  if (inRoom === bounds) return undefined;
  const pen = (PEN_ROOM_MM * scale) / 1000;
  const low = (k: 'x' | 'y') => (inRoom.min[k] > bounds.min[k] ? inRoom.min[k] : bounds.min[k] - pen);
  const high = (k: 'x' | 'y') => (inRoom.max[k] < bounds.max[k] ? inRoom.max[k] : bounds.max[k] + pen);
  return { min: { x: low('x'), y: low('y') }, max: { x: high('x'), y: high('y') } };
}

/** `room` on the paper, no larger than the viewport's own crop `clip`. */
export function roomOnPaper(room: Extent, toPaper: (p: { x: number; y: number }) => { x: number; y: number }, clip: PaperRect): PaperRect {
  const a = toPaper(room.min), b = toPaper(room.max);
  const x = Math.max(clip.x, Math.min(a.x, b.x)), y = Math.max(clip.y, Math.min(a.y, b.y));
  return { x, y, width: Math.max(0, Math.min(clip.x + clip.width, Math.max(a.x, b.x)) - x), height: Math.max(0, Math.min(clip.y + clip.height, Math.max(a.y, b.y)) - y) };
}
