/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The painted panes of an elevation's or section's windows (#980) as overlays: a fill under the linework and the hatch strokes over it,
 * each tagged with the window class so the CAD layer standard gives them the window's layer. The geometry is the engine's
 * (`paneGeometry`, the same the headless PDF, SVG and DXF draw); this only puts it on the app's overlay pens.
 */

import { PANE_CLASS, paneGeometry, panePaintOf, type OpeningSymbol, type ViewGraphics } from '@bimvoice/ifcsheet';
import type { HatchPattern } from '@/drafting/hatch/pattern';
import type { PlanOverlay } from './plan-overlays';

/** The overlays of the panes of `symbols` painted as `graphics` says: none when the view leaves its panes blank. `hatchPen` is the hatch's pen, paper millimetres. */
export function paneOverlays(symbols: readonly OpeningSymbol[], graphics: Pick<ViewGraphics, 'categories'> | undefined, patterns: readonly HatchPattern[], hatchPen: number): PlanOverlay[] {
  const g = paneGeometry(symbols, panePaintOf(graphics), patterns);
  if (!g) return [];
  const out: PlanOverlay[] = [];
  if (g.fill) out.push({ layer: 'COLOUR', width: 0, fill: g.fill, ifcType: PANE_CLASS, shapes: g.loops.map((pts) => ({ type: 'polyline', pts, closed: true })) });
  if (g.segments.length > 0) out.push({ layer: 'HATCH', width: hatchPen, ifcType: PANE_CLASS, shapes: g.segments.map((s) => ({ type: 'line', a: s.a, b: s.b })) });
  return out;
}
