/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The painted panes of a view's windows (`pane-paint.ts`) as the headless sheet draws them (#980): the colour as a fill under the
 * linework, the hatch as strokes on the hatch layer, both clipped to the viewport and tagged with the window class so a CAD layer
 * standard puts them on the window's own layer. The app's sheets draw the same geometry (`project/pane-overlays.ts` there).
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import { clipPolygon, clipPolyline } from './clip.js';
import type { HatchPattern } from './hatch-pattern.js';
import type { OpeningSymbol } from './opening-symbols.js';
import { paneGeometry, type PanePaint } from './pane-paint.js';
import type { SheetPen } from './sheet-graphic.js';
import type { SheetFill } from './sheet-colours.js';
import type { Rect } from './sheet-frame.js';

/** The class the panes are tagged with. */
export const PANE_CLASS = 'IfcWindow';
const INK = '#000000';

/** The fill and hatch pens of the panes of `symbols` painted with `paint`, on the paper through `at`, clipped to `box`; hatch strokes are `hatchPen` paper millimetres wide. */
export function panesOnSheet(
  symbols: readonly OpeningSymbol[], paint: PanePaint | null, patterns: readonly HatchPattern[], at: (p: Point2D) => Point2D, box: Rect, hatchPen: number,
): { fills: SheetFill[]; pens: SheetPen[] } {
  const g = paneGeometry(symbols, paint, patterns);
  if (!g) return { fills: [], pens: [] };
  const fills: SheetFill[] = [];
  if (g.fill) {
    const loops = g.loops.map((l) => clipPolygon(l.map(at), box)).filter((l) => l.length >= 3).map((l) => [...l, l[0]]);
    if (loops.length > 0) fills.push({ loops, colour: g.fill, ifcType: PANE_CLASS });
  }
  const runs = g.segments.flatMap((s) => {
    const a = at(s.a), b = at(s.b);
    // A dot (a zero-length stroke) is a speck a tenth of a millimetre long.
    return clipPolyline([a, a.x === b.x && a.y === b.y ? { x: b.x + 0.1, y: b.y } : b], box);
  });
  const pens: SheetPen[] = runs.length > 0 ? [{ layer: 'HATCH', stroke: INK, width: hatchPen, fill: null, runs, regions: [], ifcType: PANE_CLASS }] : [];
  return { fills, pens };
}
