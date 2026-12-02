/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How a view paints the panes of its windows in an elevation or section (#980), and whether it draws the doors' and windows' opening
 * lines there (#965). Both are the view's graphics: the Windows category's `paneFill`, `paneHatch` and `paneHatchScale` (so a view
 * template carries them with the rest of the category, and a drawing overrides them as it overrides a category's line weight), and
 * `elevationOpeningLines`. Blank is the default: a view that says nothing draws its panes empty and its opening lines as before.
 *
 * The app's drawing and sheets and the headless sheets (PDF, SVG, DXF) all read the same geometry from `paneGeometry`, so a pane is
 * filled and hatched in the same places wherever it is drawn.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import { hatchDefaults } from './hatch-defaults.js';
import { hatchSegments, type HatchSegment } from './hatch-fill.js';
import { HATCH_UNIT_M, findPattern } from './hatch-library.js';
import type { HatchPattern } from './hatch-pattern.js';
import type { OpeningSymbol } from './opening-symbols.js';
import type { ViewGraphics } from './view-graphics-types.js';

/** The category whose panes these are. */
export const PANE_CATEGORY = 'windows';
/** Strokes of hatch one view draws at most: a pattern too fine for its panes gives up rather than flood the sheet. */
const MAX_STROKES = 20000;

/** How the panes of a view's windows are painted: a colour (`#rrggbb`), a hatch pattern over it, or both. */
export interface PanePaint {
  fill?: string;
  hatch?: string;
  /** Pattern units (`HATCH_UNIT_M` metres each) per pattern length. */
  hatchScale: number;
}

/** The paint of a view's panes, or null when the view leaves them blank. */
export function panePaintOf(graphics: Pick<ViewGraphics, 'categories'> | undefined): PanePaint | null {
  const g = graphics?.categories?.[PANE_CATEGORY];
  if (!g?.paneFill && !g?.paneHatch) return null;
  return { ...(g.paneFill ? { fill: g.paneFill } : {}), ...(g.paneHatch ? { hatch: g.paneHatch, hatchScale: g.paneHatchScale ?? hatchDefaults(g.paneHatch).scale } : { hatchScale: 1 }) };
}

/** Whether an elevation or section draws the opening lines of its doors and windows: on unless the view's graphics say `elevationOpeningLines: false`. */
export const openingLinesOn = (graphics: Pick<ViewGraphics, 'elevationOpeningLines'> | undefined): boolean => graphics?.elevationOpeningLines !== false;

/** What `elevationOpeningSymbols` is asked for besides the view's own meshes. */
export interface ElevationSymbolOptions {
  /** Default true. */
  openingLines?: boolean;
  /** Find the panes of the windows (default false: nothing to paint them with). */
  panes?: boolean;
}

/** The options a view's graphics give `elevationOpeningSymbols`. */
export function elevationSymbolOptions(graphics: Pick<ViewGraphics, 'categories' | 'elevationOpeningLines'> | undefined): ElevationSymbolOptions {
  return { openingLines: openingLinesOn(graphics), panes: panePaintOf(graphics) !== null };
}

/** The painted panes in the drawing's own frame: the loops to fill, and the strokes of the hatch over them. */
export interface PaneGeometry {
  loops: Point2D[][];
  /** The pattern's strokes over the loops. Empty without a hatch. */
  segments: HatchSegment[];
  /** The fill colour: the paint's, or the hatch's ink for a solid pattern. Absent: no fill. */
  fill?: string;
}

const INK = '#000000';

/** The panes of `symbols` painted with `paint`: null when there is nothing to paint (no panes, or a pattern that is unknown and no colour). */
export function paneGeometry(symbols: readonly OpeningSymbol[], paint: PanePaint | null, patterns: readonly HatchPattern[]): PaneGeometry | null {
  if (!paint) return null;
  const loops: Point2D[][] = [];
  for (const s of symbols) for (const p of s.panes ?? []) if (p.type === 'polyline' && p.pts.length >= 3) loops.push(p.pts.map((q) => ({ x: q.x, y: q.y })));
  if (loops.length === 0) return null;
  const pattern = paint.hatch ? findPattern(paint.hatch, patterns) : undefined;
  const segments = pattern && !pattern.solid ? hatchSegments(loops, pattern, { scale: paint.hatchScale * HATCH_UNIT_M, angleDeg: 0, maxSegments: MAX_STROKES }).segments : [];
  const fill = paint.fill ?? (pattern?.solid ? INK : undefined);
  if (!fill && segments.length === 0) return null;
  return { loops, segments, ...(fill ? { fill } : {}) };
}
