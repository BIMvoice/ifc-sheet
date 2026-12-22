/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A window or door modelled in more detail than a sheet can print (a louvred or shuttered window of hundreds of slats, each with
 * rounded edges: 1,445 projected lines in one square metre in the Rhino export of a sample model) prints as a solid black rectangle at 1:100, where
 * its lines lie closer than the pen is wide. A drafter draws such a window by its outline. `withLegibleJoinery` does that at a coarse
 * detail level (`atDetailLevel`, the one place the drawing is simplified, so the app and the headless sheets agree): the projected lines
 * of a window or door packed closer than `MIN_LINE_SPACING_M` on average are replaced by the rectangle that bounds them. The window's
 * symbol (frame, panes, opening marks) is drawn over it as for any other window.
 */

import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';

/**
 * The mean spacing of the lines of an element, in metres of the model, under which they are too close to read at a coarse level
 * (1:100 and smaller): 50 mm is 0.5 mm on paper, two pen widths. A plain window is 5 to 12 m of line per square metre (80 mm and more);
 * the louvred ones are 43 to 56 (about 20 mm).
 */
export const MIN_LINE_SPACING_M = 0.05;

/** Fewer lines than this are never too many, however small the element: a small plain window is a handful. */
const MIN_LINES = 50;

const JOINERY = /^IFC(WINDOW|DOOR)(STANDARDCASE)?$/i;

interface Group { lines: DrawingLine[]; length: number; minX: number; minY: number; maxX: number; maxY: number }

/** The outline of a dense element: the rectangle bounding its lines, in the first line's own style, at the nearest depth. */
function outlineOfGroup(g: Group): DrawingLine[] {
  const first = g.lines[0];
  const depth = Math.min(...g.lines.map((l) => Math.min(l.depth, l.depthEnd ?? l.depth)));
  const corners = [{ x: g.minX, y: g.minY }, { x: g.maxX, y: g.minY }, { x: g.maxX, y: g.maxY }, { x: g.minX, y: g.maxY }];
  return corners.map((start, i) => {
    const { depthEnd: _end, ...rest } = first;
    return { ...rest, line: { start, end: corners[(i + 1) % 4] }, depth };
  });
}

/** `drawing` with the projected lines of each window and door too dense to print replaced by their bounding rectangle; the same object when none is. */
export function withLegibleJoinery<D extends Drawing2D>(drawing: D): D {
  const groups = new Map<string, Group>();
  for (const l of drawing.lines) {
    if (!JOINERY.test(l.ifcType) || l.category === 'cut' || l.visibility === 'hidden' || l.category === 'hidden') continue;
    const key = `${l.modelIndex}:${l.entityId}`;
    const g = groups.get(key) ?? { lines: [], length: 0, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    g.lines.push(l);
    g.length += Math.hypot(l.line.end.x - l.line.start.x, l.line.end.y - l.line.start.y);
    for (const q of [l.line.start, l.line.end]) {
      g.minX = Math.min(g.minX, q.x); g.maxX = Math.max(g.maxX, q.x); g.minY = Math.min(g.minY, q.y); g.maxY = Math.max(g.maxY, q.y);
    }
    groups.set(key, g);
  }
  const dense = new Map<DrawingLine, Group>();
  for (const g of groups.values()) {
    const area = (g.maxX - g.minX) * (g.maxY - g.minY);
    if (g.lines.length >= MIN_LINES && g.length > 0 && area / g.length < MIN_LINE_SPACING_M) for (const l of g.lines) dense.set(l, g);
  }
  if (dense.size === 0) return drawing;
  const placed = new Set<Group>();
  const lines: DrawingLine[] = [];
  for (const l of drawing.lines) {
    const g = dense.get(l);
    if (!g) { lines.push(l); continue; }
    if (placed.has(g)) continue;
    placed.add(g);
    lines.push(...outlineOfGroup(g));
  }
  return { ...drawing, lines };
}
