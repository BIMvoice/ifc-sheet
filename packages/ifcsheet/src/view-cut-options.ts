/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How a view is cut: the settings the app's drawing hook (`useDrawingGeneration`) and the engine's sheets
 * (`view-drawings.ts`) both hand the generator, for a plan, an elevation and a section alike (#627). The app once cut
 * every view classified and with the Rust outline while the engine did so for plans only, so the projection lines of an
 * elevation or a section differed on non-box geometry.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { PlanProjectView, ProjectView } from './document.js';

/** What the generator is asked to produce for a view whose projection is `projectionOn`. */
export interface ViewCutOptions {
  /** Classify occlusion always (#6615): whether the hidden edges are drawn is `viewShowsHidden`, not this. */
  includeHiddenLines: boolean;
  includeProjection: boolean;
  includeEdges: boolean;
  mergeLines: boolean;
  /** Project non-extruded geometry through the Rust `meshOutline2d` outline, where the wasm build has it. */
  outline: boolean;
}

export function viewCutOptions(projectionOn: boolean, outlineAvailable: boolean): ViewCutOptions {
  return { includeHiddenLines: projectionOn, includeProjection: projectionOn, includeEdges: projectionOn, mergeLines: true, outline: projectionOn && outlineAvailable };
}

/** Whether a view draws the lines the hidden-line pass found occluded (dashed). A plan (floor, ceiling, site, detail of a plan) does; a section, an elevation, an interior elevation and an axonometric do not unless the view sets `showHidden` (#557). */
export function viewShowsHidden(view: Pick<ProjectView, 'kind' | 'showHidden'>): boolean {
  return view.showHidden ?? view.kind === 'plan';
}

/**
 * Whether a plan draws, dashed, what lies below its level's floor (`showLowerFloor`): the floor
 * below seen through the slab. Absent: it does, as plans always have.
 */
export function viewShowsLowerFloor(view: Pick<PlanProjectView, 'showLowerFloor'>): boolean {
  return view.showLowerFloor !== false;
}

/**
 * A line lying on the floor plane is not below it; this absorbs the plane's arithmetic, which a
 * percentage round trip can leave a few ulps off (#628).
 */
const LOWER_FLOOR_EPSILON_M = 1e-6;

/**
 * `drawing` without the dashed lines below the plan's floor: its hidden lines deeper than its
 * `cutHeight` (the floor sits that far under the cut), which are the floor below seen through the
 * slab. The overhead band (depth 0), this floor's hidden lines and what shows through an opening
 * (visible) stay. Returns `drawing` itself when the view keeps the floor below.
 */
export function drawingWithoutLowerFloor(drawing: Drawing2D, view: Pick<PlanProjectView, 'cutHeight' | 'showLowerFloor'>): Drawing2D {
  if (viewShowsLowerFloor(view)) return drawing;
  const floor = view.cutHeight + LOWER_FLOOR_EPSILON_M;
  const dashed = (l: Drawing2D['lines'][number]): boolean => l.visibility === 'hidden' || l.category === 'hidden';
  const lines = drawing.lines.filter((l) => !(dashed(l) && Math.min(l.depth, l.depthEnd ?? l.depth) > floor));
  return lines.length === drawing.lines.length ? drawing : { ...drawing, lines };
}

/** How far beyond what a plan cuts an element overhead may lie and still be drawn, metres (`drawingWithoutFarOverhead`). */
export const OVERHEAD_REACH_M = 2;

type Line = Drawing2D['lines'][number];
/** A line the plan sees overhead: above its cut, drawn dashed. */
const overhead = (l: Line): boolean => l.category !== 'cut' && l.visibility !== 'visible' && Math.max(l.depth, l.depthEnd ?? l.depth) <= 0;

/**
 * `drawing` without the elements it sees overhead that lie wholly away from what it cuts: farther than `OVERHEAD_REACH_M`
 * outside the box of its cut faces and cut lines. The overhead band ends at the floor of the storey above, which is that
 * storey's lowest point, so the element that sets it is drawn by its underside however far it lies: a sample model's outside road,
 * 13 m from the underground tanks, framed the tank plan 70 m wide. A roof's eaves or a canopy beside the walls stay.
 * The bounds are those of what is kept when anything is left out; a drawing that cuts nothing is returned as it is.
 */
export function drawingWithoutFarOverhead(drawing: Drawing2D): Drawing2D {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const take = (p: { x: number; y: number }): void => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); };
  for (const p of drawing.cutPolygons) for (const q of p.polygon.outer) take(q);
  for (const l of drawing.lines) if (l.category === 'cut') { take(l.line.start); take(l.line.end); }
  if (x0 > x1) return drawing;
  const [ax0, ax1, ay0, ay1] = [x0 - OVERHEAD_REACH_M, x1 + OVERHEAD_REACH_M, y0 - OVERHEAD_REACH_M, y1 + OVERHEAD_REACH_M];
  // Each element by the box of its overhead lines: left out only when that box misses the reach.
  const boxes = new Map<string, [number, number, number, number]>();
  const key = (l: Line): string => `${l.modelIndex}:${l.entityId}`;
  for (const l of drawing.lines) {
    if (!overhead(l)) continue;
    const b = boxes.get(key(l)) ?? [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of [l.line.start, l.line.end]) { b[0] = Math.min(b[0], p.x); b[1] = Math.max(b[1], p.x); b[2] = Math.min(b[2], p.y); b[3] = Math.max(b[3], p.y); }
    boxes.set(key(l), b);
  }
  const far = new Set([...boxes].filter(([, b]) => b[1] < ax0 || b[0] > ax1 || b[3] < ay0 || b[2] > ay1).map(([k]) => k));
  if (far.size === 0) return drawing;
  const lines = drawing.lines.filter((l) => !(overhead(l) && far.has(key(l))));
  for (const l of lines) { take(l.line.start); take(l.line.end); }
  return { ...drawing, lines, bounds: { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } } };
}
