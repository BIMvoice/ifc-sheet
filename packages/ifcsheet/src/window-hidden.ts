/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A plan's window draws no hidden line through it (#557). Looking down through a window's opening, a plan finds the edges the wall
 * under the sill hides: the floor slab's edge, which lies within the wall's thickness, and the joints of the wall below. They came out
 * as dashed lines along every window of every model, so a window read as an opening above the cut. A drafter draws the window
 * there and nothing under it. A hidden line is cut where it enters a window's frame (`windowFrames`, the frame its symbol draws,
 * fitted to the wall's opening) and kept outside it: a roof or a balcony edge that runs past the wall is still drawn dashed beyond it.
 *
 * The app's drafting view and sheets and the engine's sheets (PDF, DXF) all call `withoutHiddenInWindows` on a plan's drawing.
 */

import type { Drawing2D, DrawingLine, Point2D } from '@ifc-lite/drawing-2d';
import type { DraftShape } from './draft-types.js';
import type { OpeningSymbol } from './opening-symbols.js';

/** How close to a frame's edge, metres, a point counts as on it: a slab edge along the wall's face lies on the frame. */
const ON_EDGE = 2e-3;

/** The closed outlines among `shapes`: a window symbol's frame. */
export function closedOutlines(shapes: readonly DraftShape[]): Point2D[][] {
  return shapes.flatMap((s) => (s.type === 'polyline' && s.closed && s.pts.length >= 3 ? [s.pts] : []));
}

/** The frames of a plan's window symbols, drawing coordinates. */
export function windowFrames(symbols: readonly OpeningSymbol[]): Point2D[][] {
  return symbols.filter((s) => s.kind === 'window').flatMap((s) => closedOutlines([...s.shapes, ...(s.heavy ?? [])]));
}

const isHidden = (l: DrawingLine): boolean => l.visibility === 'hidden' || l.category === 'hidden';

/** `drawing` with its hidden lines left out inside `frames`, and cut where they cross a frame's edge. */
export function withoutHiddenInWindows<D extends Drawing2D>(drawing: D, frames: readonly (readonly Point2D[])[]): D {
  if (frames.length === 0) return drawing;
  const boxes = frames.map(boxOf);
  let changed = false;
  const lines = drawing.lines.flatMap((l) => {
    if (!isHidden(l)) return [l];
    const parts = outsideFrames(l, frames, boxes);
    if (parts.length !== 1 || parts[0] !== l) changed = true;
    return parts;
  });
  return changed ? { ...drawing, lines } : drawing;
}

interface Box { x0: number; y0: number; x1: number; y1: number }

function boxOf(frame: readonly Point2D[]): Box {
  const xs = frame.map((p) => p.x), ys = frame.map((p) => p.y);
  return { x0: Math.min(...xs) - ON_EDGE, y0: Math.min(...ys) - ON_EDGE, x1: Math.max(...xs) + ON_EDGE, y1: Math.max(...ys) + ON_EDGE };
}

/** The parts of `l` outside every frame; `[l]` itself when no frame touches it. */
function outsideFrames(l: DrawingLine, frames: readonly (readonly Point2D[])[], boxes: readonly Box[]): DrawingLine[] {
  const { start: a, end: b } = l.line;
  const lb = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
  // The parameter intervals along the line still drawn.
  let kept: [number, number][] = [[0, 1]];
  for (let i = 0; i < frames.length && kept.length > 0; i++) {
    const box = boxes[i];
    if (lb.x1 < box.x0 || lb.x0 > box.x1 || lb.y1 < box.y0 || lb.y0 > box.y1) continue;
    const inside = insideIntervals(a, b, frames[i]);
    if (inside.length > 0) kept = subtract(kept, inside);
  }
  if (kept.length === 1 && kept[0][0] === 0 && kept[0][1] === 1) return [l];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return kept.filter(([t0, t1]) => (t1 - t0) * len > ON_EDGE).map(([t0, t1]) => part(l, t0, t1));
}

/** The parameter intervals of segment `a`→`b` inside `frame` or on its edge. */
function insideIntervals(a: Point2D, b: Point2D, frame: readonly Point2D[]): [number, number][] {
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  if (len2 === 0) return [];
  const ts = new Set<number>([0, 1]);
  const n = frame.length;
  for (let i = 0; i < n; i++) {
    const p = frame[i], q = frame[(i + 1) % n];
    // A frame corner on or near the line splits it there (a line along the frame's edge).
    const tp = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
    if (tp > 0 && tp < 1 && Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / Math.sqrt(len2) <= ON_EDGE) ts.add(tp);
    // Where it crosses the edge.
    const ex = q.x - p.x, ey = q.y - p.y, den = dx * ey - dy * ex;
    if (den === 0) continue;
    const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / den;
    const u = ((p.x - a.x) * dy - (p.y - a.y) * dx) / den;
    if (t > 0 && t < 1 && u >= -1e-9 && u <= 1 + 1e-9) ts.add(t);
  }
  const sorted = [...ts].sort((x, y) => x - y);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const [t0, t1] = [sorted[i], sorted[i + 1]];
    const m = (t0 + t1) / 2;
    if (!coversPoint(frame, { x: a.x + dx * m, y: a.y + dy * m })) continue;
    if (out.length > 0 && out[out.length - 1][1] === t0) out[out.length - 1][1] = t1;
    else out.push([t0, t1]);
  }
  return out;
}

/** Whether `p` is inside `frame` or within `ON_EDGE` of its edge. */
function coversPoint(frame: readonly Point2D[], p: Point2D): boolean {
  let inside = false;
  const n = frame.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [u, v] = [frame[i], frame[j]];
    if ((u.y > p.y) !== (v.y > p.y) && p.x < ((v.x - u.x) * (p.y - u.y)) / (v.y - u.y) + u.x) inside = !inside;
    if (distanceToSegment(p, u, v) <= ON_EDGE) return true;
  }
  return inside;
}

function distanceToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** `kept` less `cut`, both sorted, disjoint intervals. */
function subtract(kept: readonly [number, number][], cut: readonly [number, number][]): [number, number][] {
  let out = kept.map((k) => [...k] as [number, number]);
  for (const [c0, c1] of cut) {
    out = out.flatMap(([k0, k1]): [number, number][] => {
      if (c1 <= k0 || c0 >= k1) return [[k0, k1]];
      return [...(c0 > k0 ? [[k0, c0] as [number, number]] : []), ...(c1 < k1 ? [[c1, k1] as [number, number]] : [])];
    });
  }
  return out;
}

/** The part of `l` from parameter `t0` to `t1`, its depth carried along. */
function part(l: DrawingLine, t0: number, t1: number): DrawingLine {
  const { start: a, end: b } = l.line;
  const at = (t: number): Point2D => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const depthAt = (t: number): number => (l.depthEnd === undefined ? l.depth : l.depth + (l.depthEnd - l.depth) * t);
  return { ...l, line: { start: at(t0), end: at(t1) }, depth: depthAt(t0), ...(l.depthEnd === undefined ? {} : { depthEnd: depthAt(t1) }) };
}
