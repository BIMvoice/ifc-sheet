/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Continuous dimensions: each dimension after the first starts where the
 * previous one ended and sits on the previous one's dimension line, so a
 * chain of them reads as one string. Only the next point is asked for.
 */

import { dimensionLayout } from './annotation';
import type { AnnotationShape, Pt } from './types';
import { COINCIDENT, add, dist, dot, scale, sub } from './vec';

export type DimensionShape = Extract<AnnotationShape, { type: 'dimension' }>;

/**
 * The dimension that continues `prev` to `next`: from `prev.b` to `next`, same
 * variant, its line on the same infinite line as `prev`'s (at the new span's
 * midpoint, so a linear dimension keeps its horizontal / vertical sense).
 * `null` when `next` coincides with `prev.b`, or `prev` has no length.
 */
export function continueDimension(prev: DimensionShape, next: Pt): DimensionShape | null {
  const line = dimensionLayout(prev).lines[2];
  if (!line || dist(prev.b, next) < COINCIDENT || dist(line.a, line.b) < COINCIDENT) return null;
  const along = scale(sub(line.b, line.a), 1 / dist(line.a, line.b));
  const n = { x: -along.y, y: along.x };
  let end = next;
  if (prev.variant === 'aligned') {
    // An aligned run measures along its first dimension's direction (#966): the next end is the
    // point's foot on that direction, so a corner a wall's thickness off the line does not tilt the string.
    const d1 = scale(sub(prev.b, prev.a), 1 / dist(prev.a, prev.b));
    const run = dot(sub(next, prev.b), d1);
    if (Math.abs(run) < COINCIDENT) return null;
    end = add(prev.b, scale(d1, run));
  }
  const mid = scale(add(prev.b, end), 0.5);
  const at = add(mid, scale(n, dot(sub(line.a, mid), n)));
  // `text` / `textAt` belong to the one dimension they were set on.
  return { type: 'dimension', variant: prev.variant, a: prev.b, b: end, at, height: prev.height };
}
