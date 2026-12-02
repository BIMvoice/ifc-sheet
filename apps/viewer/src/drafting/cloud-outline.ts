/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The outline under a revision cloud (#973, #974): the closed polygon the scallops are drawn along. A cloud made by
 * WHATCHANGED or the revision cloud tool carries it in its draft parameters (`cloudOutline`, with the scallop radius
 * `cloudRadius`), so a grip can move a corner or a whole edge of it and the scallops are rebuilt from the moved outline.
 * A cloud made before the outline was kept has none and keeps a grip on each scallop point (it is not derived back:
 * each edge of such a cloud has its own scallop radius, so the box it was drawn round is not recoverable exactly).
 *
 * Pure: points in, points out. No store, so the grips (`./grips.ts`) and the drafting session can import it.
 */

import type { DraftParamValue, Pt } from './types';

export interface CloudRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const CLOUD_OUTLINE_PARAM = 'cloudOutline';
export const CLOUD_RADIUS_PARAM = 'cloudRadius';

/** Points along each scallop's half circle. */
const STEPS = 6;
const EPS = 1e-9;

const signedArea = (pts: readonly Pt[]): number => pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + (p.x * q.y - q.x * p.y); }, 0) / 2;

/** The corners of `box`, counter-clockwise from the lower left. */
export const rectCorners = (box: CloudRect): Pt[] => [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }];

/**
 * The scallops round `outline` (a closed polygon, at least three corners): each edge carries half circles about `radius`
 * wide bulging outward. Counter-clockwise, from the lowest-leftmost corner, so the same outline gives the same ring and a
 * box gives what a box always gave.
 */
export function scallopRing(outline: readonly Pt[], radius: number): Pt[] {
  let corners = outline.filter((p, i) => { const q = outline[(i + 1) % outline.length]; return Math.hypot(q.x - p.x, q.y - p.y) > EPS; });
  if (corners.length < 3) return [];
  if (signedArea(corners) < 0) corners = [...corners].reverse();
  let start = 0;
  corners.forEach((p, i) => { const s = corners[start]; if (p.y < s.y - EPS || (Math.abs(p.y - s.y) <= EPS && p.x < s.x - EPS)) start = i; });
  corners = [...corners.slice(start), ...corners.slice(0, start)];
  const out: Pt[] = [];
  for (let s = 0; s < corners.length; s++) {
    const a = corners[s], b = corners[(s + 1) % corners.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(len / (2 * radius)));
    const along = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const outward = { x: along.y, y: -along.x };
    const r = len / n / 2;
    for (let i = 0; i < n; i++) {
      const c = { x: a.x + along.x * (2 * i + 1) * r, y: a.y + along.y * (2 * i + 1) * r };
      for (let k = 0; k < STEPS; k++) {
        const t = Math.PI - (Math.PI * k) / STEPS;
        out.push({ x: c.x + along.x * r * Math.cos(t) + outward.x * r * Math.sin(t), y: c.y + along.y * r * Math.cos(t) + outward.y * r * Math.sin(t) });
      }
    }
  }
  return out;
}

/**
 * The outline of the union of `boxes` as an orthogonal polygon, counter-clockwise, collinear points dropped. Boxes that
 * overlap or touch along an edge make one outline; a hole inside is not followed (a cloud goes round the whole). `boxes`
 * must make one connected area; of several areas, the largest is returned.
 */
export function unionOutline(boxes: readonly CloudRect[]): Pt[] {
  if (boxes.length === 0) return [];
  const xs = [...new Set(boxes.flatMap((b) => [b.x0, b.x1]))].sort((a, b) => a - b);
  const ys = [...new Set(boxes.flatMap((b) => [b.y0, b.y1]))].sort((a, b) => a - b);
  const nx = xs.length - 1, ny = ys.length - 1;
  if (nx < 1 || ny < 1) return [];
  const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]));
  // Cell (i, j) is between xs[i]..xs[i+1] and ys[j]..ys[j+1]; padded with an empty ring so the outside is connected.
  const w = nx + 2, h = ny + 2;
  const filled = new Uint8Array(w * h);
  for (const b of boxes) {
    for (let i = xi.get(b.x0)!; i < xi.get(b.x1)!; i++) for (let j = yi.get(b.y0)!; j < yi.get(b.y1)!; j++) filled[(j + 1) * w + i + 1] = 1;
  }
  // Flood the outside from the corner; what it does not reach is inside, holes included.
  const outside = new Uint8Array(w * h);
  const stack = [0];
  outside[0] = 1;
  while (stack.length > 0) {
    const c = stack.pop()!;
    const cx = c % w, cy = Math.floor(c / w);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h || outside[y * w + x] || filled[y * w + x]) continue;
      outside[y * w + x] = 1;
      stack.push(y * w + x);
    }
  }
  const inside = (cx: number, cy: number): boolean => cx >= 0 && cy >= 0 && cx < w && cy < h && !outside[cy * w + cx];
  // Directed unit edges with the inside on the left, by grid vertex.
  const edges = new Map<string, [number, number][]>();
  const add = (x0: number, y0: number, x1: number, y1: number) => { const k = `${x0},${y0}`; edges.set(k, [...(edges.get(k) ?? []), [x1, y1]]); };
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      if (!inside(cx, cy)) continue;
      // Grid vertex of this cell's lower-left corner is (cx - 1, cy - 1) in cell units.
      const gx = cx - 1, gy = cy - 1;
      if (!inside(cx, cy - 1)) add(gx, gy, gx + 1, gy);
      if (!inside(cx + 1, cy)) add(gx + 1, gy, gx + 1, gy + 1);
      if (!inside(cx, cy + 1)) add(gx + 1, gy + 1, gx, gy + 1);
      if (!inside(cx - 1, cy)) add(gx, gy + 1, gx, gy);
    }
  }
  const loops: [number, number][][] = [];
  while (edges.size > 0) {
    const [firstKey] = edges.keys();
    const [sx, sy] = firstKey.split(',').map(Number);
    const loop: [number, number][] = [[sx, sy]];
    let [cx, cy] = [sx, sy], dir: [number, number] | null = null;
    for (;;) {
      const outs = edges.get(`${cx},${cy}`);
      if (!outs || outs.length === 0) break;
      // At a vertex where two outlines pinch, turn left (towards the inside) first, so the loop stays one piece.
      let pick = 0;
      if (dir && outs.length > 1) {
        const turn = (o: [number, number]) => dir![0] * (o[1] - cy) - dir![1] * (o[0] - cx);
        pick = outs.reduce((best, o, i) => (turn(o) > turn(outs[best]) ? i : best), 0);
      }
      const [nx2, ny2] = outs[pick];
      outs.splice(pick, 1);
      if (outs.length === 0) edges.delete(`${cx},${cy}`);
      dir = [nx2 - cx, ny2 - cy];
      [cx, cy] = [nx2, ny2];
      if (cx === sx && cy === sy) break;
      loop.push([cx, cy]);
    }
    loops.push(loop);
  }
  const toPts = (loop: [number, number][]): Pt[] => loop.map(([gx, gy]) => ({ x: xs[gx], y: ys[gy] }));
  // The outer boundary has the inside on its left (counter-clockwise: positive area); holes run the other way and were filled in.
  const outer = loops.map(toPts).filter((p) => signedArea(p) > 0).sort((a, b) => signedArea(b) - signedArea(a))[0];
  if (!outer) return [];
  return outer.filter((p, i) => {
    const a = outer[(i + outer.length - 1) % outer.length], b = outer[(i + 1) % outer.length];
    return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > EPS;
  });
}

/** The parameters that make a cloud's outline movable. */
export function outlineParams(outline: readonly Pt[], radius: number): Record<string, DraftParamValue> {
  return { [CLOUD_OUTLINE_PARAM]: outline.map((p) => `${p.x},${p.y}`).join(' '), [CLOUD_RADIUS_PARAM]: radius };
}

/** The outline a cloud carries, or null for one that has none (or a damaged one). */
export function cloudOutlineOf(params: Readonly<Record<string, DraftParamValue>>): { outline: Pt[]; radius: number } | null {
  const text = params[CLOUD_OUTLINE_PARAM], radius = params[CLOUD_RADIUS_PARAM];
  if (typeof text !== 'string' || typeof radius !== 'number' || !(radius > 0)) return null;
  const outline = text.split(' ').map((pair) => { const [x, y] = pair.split(',').map(Number); return { x, y }; });
  return outline.length >= 3 && outline.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) ? { outline, radius } : null;
}

/** The grips of an outline: key `o<i>` for corner i, `e<i>` for the midpoint of the edge from corner i to the next. */
export function outlineGrips(outline: readonly Pt[]): { key: string; at: Pt }[] {
  return [
    ...outline.map((at, i) => ({ key: `o${i}`, at })),
    ...outline.map((p, i) => { const q = outline[(i + 1) % outline.length]; return { key: `e${i}`, at: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }; }),
  ];
}

/**
 * `outline` with grip `key` dragged to `to`. An edge moves as a whole, both its corners together, across its own
 * direction (so the edges beside it keep their directions and a rectangle stays one). A corner whose two edges run
 * along the axes moves both edges with it, so dragging a corner of a rectangle resizes it; any other corner moves alone.
 * An unknown key gives the outline as it was.
 */
export function moveOutlineGrip(outline: readonly Pt[], key: string, to: Pt): Pt[] {
  const n = outline.length;
  const m = /^([oe])(\d+)$/.exec(key);
  const i = m ? Number(m[2]) : -1;
  if (!m || i < 0 || i >= n) return [...outline];
  const next = outline.map((p) => ({ ...p }));
  if (m[1] === 'e') {
    const a = outline[i], b = outline[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < EPS) return next;
    const normal = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const d = (to.x - mid.x) * normal.x + (to.y - mid.y) * normal.y;
    for (const k of [i, (i + 1) % n]) next[k] = { x: outline[k].x + normal.x * d, y: outline[k].y + normal.y * d };
    return next;
  }
  const c = outline[i], pi = (i + n - 1) % n, ni = (i + 1) % n, p = outline[pi], q = outline[ni];
  const same = (u: number, v: number) => Math.abs(u - v) <= EPS;
  if (same(p.x, c.x) && same(q.y, c.y)) { next[pi] = { x: to.x, y: p.y }; next[ni] = { x: q.x, y: to.y }; }
  else if (same(p.y, c.y) && same(q.x, c.x)) { next[pi] = { x: p.x, y: to.y }; next[ni] = { x: to.x, y: q.y }; }
  next[i] = { x: to.x, y: to.y };
  return next;
}
