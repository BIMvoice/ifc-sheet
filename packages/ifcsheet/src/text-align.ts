/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How a drafted text is aligned (#977). Two things, kept apart:
 *  - the lines inside the block, by the text style (`TextStyle.align`) or the element's own `o.align`, read when the text is drawn;
 *  - what the insertion point of a text means, the left, the middle or the right of its block (`align` on the shape, absent: left).
 *
 * A change of alignment moves the insertion point along the block instead of the block (`reanchored`), so a text already drawn stays
 * where it is and only grows the other way when its words change. Tags and labels keep a left insertion point: their box is what they
 * were placed by, so only their lines move inside it.
 */

import { readableDeg } from './draft-look.js';
import type { AnnotationShape, DraftEntity, Pt, TextAlign } from './draft-types.js';

type TextShape = Extract<AnnotationShape, { type: 'text' }>;

/** The way a view's screen runs (`annotationFrameOf`): up +1 for sections and elevations, right -1 for a side view. */
interface Frame {
  up: 1 | -1;
  right: 1 | -1;
}

/** Where along a block's width the alignment holds it: its left end, its middle, its right end. */
export const alignFactor = (align: TextAlign | undefined): number => (align === 'center' ? 0.5 : align === 'right' ? 1 : 0);

/** What a shape keeps of its alignment: nothing for left, so a drawing made before the choice existed is the same. */
export const storedAlign = (align: TextAlign | undefined): { align?: Exclude<TextAlign, 'left'> } => (align && align !== 'left' ? { align } : {});

/** The way a text turned `rotation` runs in the drawing as it reads on the screen (`readableDeg`): against its own rotation where the screen folds it. */
export function textRun(rotation: number, frame: Frame): Pt {
  const deg = (Math.atan2(-frame.up * Math.sin(rotation), frame.right * Math.cos(rotation)) * 180) / Math.PI;
  const sign = Math.abs(readableDeg(deg) - deg) > 90 ? -1 : 1;
  return { x: sign * Math.cos(rotation), y: sign * Math.sin(rotation) };
}

/** The way a text's lines follow each other down the page, in the drawing, for a text running `run` (`textRun`). */
export const textDown = (run: Pt, { up, right }: Frame): Pt => ({ x: right * up * run.y, y: -right * up * run.x });

/** `shape` with its insertion point at `align` of its block, `width` wide in drawing units; the block stays where it is. The same object when nothing changes. */
export function reanchored(shape: TextShape, align: TextAlign | undefined, width: number, frame: Frame): TextShape {
  const want = storedAlign(align);
  if (want.align === shape.align) return shape;
  const by = (alignFactor(want.align) - alignFactor(shape.align)) * width;
  const run = textRun(shape.rotation, frame);
  const { align: _old, ...rest } = shape;
  return { ...rest, p: { x: shape.p.x + run.x * by, y: shape.p.y + run.y * by }, ...want };
}

/** The params a text written by hand carries; anything else (`labelOf`, a section's letter, a detail's name) says it was placed by what made it. */
const OWN_PARAMS: ReadonlySet<string> = new Set(['textStyle', 'dimStyle', 'atype', 'ptext']);

/** A text a person wrote, whose insertion point follows its alignment; not a tag, a label or a mark, which are placed by their box. */
export function isFreeText(d: DraftEntity): d is DraftEntity & { shape: TextShape } {
  return d.shape.type === 'text' && Object.keys(d.params).every((k) => k.startsWith('o.') || OWN_PARAMS.has(k));
}
