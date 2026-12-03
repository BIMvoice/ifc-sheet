/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The width handle of a text (#978): a grip on the middle of the right edge of its box. Dragging it sets the width the text wraps
 * in, measured from the box's left edge along the text; taking the width off gives the text back its own length. Either way the
 * left edge of the box stays where it is, so a centred or right-aligned text does not jump: its insertion point moves instead.
 */

import { rotatePt } from './draft-vec.js';
import type { AnnotationShape, Pt } from './draft-types.js';
import { alignFactor } from './text-align.js';
import { tableWidthEm, type TextFace } from './text-advance.js';
import { textBlock } from './text-block.js';
import { wrapWidthOf } from './text-wrap.js';

type TextShape = Extract<AnnotationShape, { type: 'text' }>;
type WidthOf = (line: string, face?: TextFace) => number;

/** The narrowest a text may be made, in its text heights. */
export const MIN_WRAP_WIDTH = 1;

/** The text's box in its own frame, its width, the left edge of its box on the drawing and the way the text runs there. */
function boxOf(shape: TextShape, widthOf: WidthOf) {
  const wrap = wrapWidthOf(shape);
  const { box } = textBlock(shape.text, shape.height, undefined, undefined, widthOf, { anchor: shape.align, ...(wrap === undefined ? {} : { width: wrap }) });
  const run = { x: Math.cos(shape.rotation), y: Math.sin(shape.rotation) };
  return { box, width: box.x1 - box.x0, run, left: { x: shape.p.x + run.x * box.x0, y: shape.p.y + run.y * box.x0 } };
}

/** Where the width handle of a text is: the middle of the right edge of its box, in a view whose screen-up is `up`. */
export function wrapHandleOf(shape: TextShape, up: 1 | -1, widthOf: WidthOf = tableWidthEm): Pt {
  const { box } = boxOf(shape, widthOf);
  return rotatePt({ x: shape.p.x + box.x1, y: shape.p.y - ((box.y0 + box.y1) / 2) * up }, shape.p, shape.rotation);
}

/** The width a drag of the handle to `q` gives: from the box's left edge to `q` along the text, never under `MIN_WRAP_WIDTH` heights. */
export function wrapWidthAt(shape: TextShape, q: Pt, widthOf: WidthOf = tableWidthEm): number {
  const { left, run } = boxOf(shape, widthOf);
  return Math.max(MIN_WRAP_WIDTH * shape.height, (q.x - left.x) * run.x + (q.y - left.y) * run.y);
}

/** `shape` wrapped in `width` (drawing units), or unwrapped for none, with the left edge of its box where it was. */
export function withWrapWidth(shape: TextShape, width: number | undefined, widthOf: WidthOf = tableWidthEm): TextShape {
  const { left, run } = boxOf(shape, widthOf);
  const { width: _old, ...rest } = shape;
  const next: TextShape = width !== undefined && width > 0 ? { ...rest, width } : rest;
  const f = alignFactor(shape.align);
  if (f === 0) return next;
  // The insertion point is the middle or the right of the new box: as far along from the left edge as that.
  const along = f * boxOf(next, widthOf).width;
  return { ...next, p: { x: left.x + run.x * along, y: left.y + run.y * along } };
}
