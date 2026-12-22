/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A radius, diameter or angular dimension as the DXF needs it to write a DIMENSION entity: the points it measures, on the paper, and its
 * style's sizes. As for a linear one (`sheet-dimension.ts`), only one drawn whole has it; a dimension a viewport's box cut stays loose.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import type { DimensionLayout } from './dimension-layout.js';
import type { DimStyle } from './draft-styles.js';
import { drawnWhole } from './sheet-dimension.js';
import type { SheetCurvedDimension } from './sheet-stroke.js';

type Pt = { x: number; y: number };

/** `{ curved }` for the line stroke of a radial or angular `shape` laid out as `layout`, or nothing when its lines were cut. */
export function sheetCurved(
  shape: { type: 'radial'; c: Pt; diameter: boolean } | { type: 'angular'; c: Pt; a: Pt; b: Pt },
  layout: DimensionLayout, runs: readonly (readonly Point2D[])[], at: (p: Pt) => Point2D, style: Pick<DimStyle, 'arrow' | 'arrowSize' | 'placement'>,
): { curved: SheetCurvedDimension } | Record<string, never> {
  if (layout.arc || layout.lines.length === 0 || !drawnWhole(layout, runs, at)) return {};
  const [first, second] = layout.ticks;
  // A radius ticks the circle; a diameter ticks both ends, the first on the circle, the second at the far end.
  const shapeOf = (): SheetCurvedDimension['shape'] | null => {
    if (shape.type === 'angular') return { kind: 'angular', c: at(shape.c), a: at(shape.a), b: at(shape.b), arc: at(layout.textAt) };
    if (!first) return null;
    return shape.diameter && second ? { kind: 'diameter', a: at(first.at), b: at(second.at) } : { kind: 'radius', c: at(shape.c), rim: at(first.at) };
  };
  const found = shapeOf();
  return found ? { curved: { shape: found, arrowSize: Math.max(style.arrowSize, 0.75), tick: style.arrow === 'tick', above: style.placement !== 'centered' } } : {};
}
