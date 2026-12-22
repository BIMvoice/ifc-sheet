/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A linear dimension as the DXF needs it to write a DIMENSION entity (the DXF audit of 2026-12-18, item 5): the two points it measures,
 * its dimension line's ends and its style's sizes, on the paper. Only a dimension drawn whole has it: one a viewport's box cut stays
 * loose lines, since a DIMENSION cannot be partly drawn.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import type { DimensionLayout } from './dimension-layout.js';
import type { DimStyle } from './draft-styles.js';
import type { SheetDimension } from './sheet-stroke.js';

type Pt = { x: number; y: number };

const dist = (p: Point2D, q: Point2D) => Math.hypot(q.x - p.x, q.y - p.y);

/** Whether the layout's lines were drawn as laid out: each one run with the ends it was laid out with, none cut by a viewport's box. */
export function drawnWhole(layout: DimensionLayout, runs: readonly (readonly Point2D[])[], at: (p: Pt) => Point2D): boolean {
  return layout.lines.length === runs.length && layout.lines.every((l, i) => runs[i].length === 2 && dist(runs[i][0], at(l.a)) < 1e-9 && dist(runs[i][1], at(l.b)) < 1e-9);
}

/** `{ dimension }` for the line stroke of `shape` laid out as `layout`, or nothing when its lines were cut (`runs` are what was drawn). */
export function sheetDimension(
  shape: { a: Pt; b: Pt; variant: 'aligned' | 'linear' }, layout: DimensionLayout, runs: readonly (readonly Point2D[])[], at: (p: Pt) => Point2D,
  style: Pick<DimStyle, 'arrow' | 'arrowSize' | 'placement'>,
): { dimension: SheetDimension } | Record<string, never> {
  const [extA, , line] = layout.lines;
  if (!extA || !line || layout.arc) return {};
  if (!drawnWhole(layout, runs, at)) return {};
  const from = at(line.a), to = at(line.b);
  return {
    dimension: {
      a: at(shape.a), b: at(shape.b), from, to, aligned: shape.variant === 'aligned',
      arrowSize: Math.max(style.arrowSize, 0.75), tick: style.arrow === 'tick',
      extGap: dist(at(shape.a), at(extA.a)), extOver: dist(at(extA.b), from), above: style.placement !== 'centered',
    },
  };
}
