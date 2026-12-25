/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The names and figures a line across the plan (a section's cut line, a dashed outline) runs through where no place is clear of it:
 * a lift both section lines cross, a door's width on the line between two facades. They get paper behind them (`mask`), so the line
 * breaks at the text instead of running through its letters.
 */

import { dimensionLayout } from '../dimension-figure.js';
import type { DraftEntity, EntityShape, Pt } from '../draft-types.js';
import { boxOf } from './outline.js';
import { figureBoxIn, textBoxIn, type DimAllMeasure } from './measure.js';
import { segmentHitsRect } from './tag-clear.js';

/** Clearance round the letters, in text heights. */
const CLEAR = 0.1;

/** `l` made longer by `by` at both ends. */
export function drawnOut(l: { a: Pt; b: Pt }, by: number): { a: Pt; b: Pt } {
  const [dx, dy] = [l.b.x - l.a.x, l.b.y - l.a.y], k = by / (Math.hypot(dx, dy) || 1);
  return { a: { x: l.a.x - dx * k, y: l.a.y - dy * k }, b: { x: l.b.x + dx * k, y: l.b.y + dy * k } };
}

/** `shape` with paper behind its text when one of `lines` runs through it, without when none does; itself when nothing changes, or it is no plain text or figure. */
export function maskedOver<S extends EntityShape>(shape: S, lines: readonly { a: Pt; b: Pt }[], m: DimAllMeasure): S {
  if (shape.type !== 'dimension' && !(shape.type === 'text' && !shape.frame)) return shape;
  const pts = shape.type === 'dimension'
    ? figureBoxIn(m, dimensionLayout(shape, {}, m.frame, m.widthOf), shape.height)
    : textBoxIn(m, shape.p, shape.text, shape.height, shape.rotation, undefined, shape.align);
  const box = boxOf(pts), struck = lines.some((l) => segmentHitsRect(l, box, CLEAR * shape.height));
  if (struck === (shape.mask === true)) return shape;
  const { mask: _, ...bare } = shape;
  return (struck ? { ...bare, mask: true } : bare) as S;
}

/** `drafts` with paper behind each text a line runs through. */
export const maskOverLines = (drafts: readonly DraftEntity[], lines: readonly { a: Pt; b: Pt }[], m: DimAllMeasure): DraftEntity[] =>
  drafts.map((d) => { const shape = maskedOver(d.shape, lines, m); return shape === d.shape ? d : { ...d, shape }; });
