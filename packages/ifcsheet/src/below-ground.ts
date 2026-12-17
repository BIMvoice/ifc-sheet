/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a facade elevation draws below its ground line (#557). `withGroundLine` (`ground.ts`, #1059) turns every line under the
 * ground into a hidden one, so a model with a basement printed a dense band of dashed basement windows, stairs and wall joints under
 * its ground line. A drafter draws the dashed outline of what is in the ground and nothing inside it. The view's graphics choose
 * (`ViewGraphics.belowGround`, a template carries it):
 *
 *  - `outline` (the default): the outer outline of what lies below the ground, one shape per connected part, dashed;
 *  - `all`: every hidden line below the ground, as before;
 *  - `none`: nothing below the ground line.
 *
 * The outline is read off the drawing's own lines below the ground (`isBelowGround`), closed at the top by the ground line: they are
 * split where they meet, and of the shapes they bound only the boundary each connected part shows outside is kept. A part that lies
 * wholly inside another (a basement window in a basement wall) is left out with its inside. So it works the same for any model,
 * on the drawing the app and the engine both make, before it is styled: the drafting view, the sheets, the PDF and the DXF.
 */

import type { Drawing2D, DrawingLine, Point2D } from '@ifc-lite/drawing-2d';
import { segmentGrid } from './cut-join.js';
import { downward, isBelowGround, type BelowGroundLine } from './ground.js';
import type { BelowGround, ViewGraphics } from './view-graphics-types.js';

export type { BelowGround };
export const BELOW_GROUND: readonly BelowGround[] = ['outline', 'all', 'none'];

/** What a view draws below its ground line: its graphics' own (a template's, or the view's over it), else the outline. */
export const resolveBelowGround = (graphics: Pick<ViewGraphics, 'belowGround'> | undefined): BelowGround => graphics?.belowGround ?? 'outline';

/** `drawing` with what lies below its ground line drawn as `mode` says; a drawing with nothing below its ground line as it is. */
export function atBelowGround<D extends Drawing2D>(drawing: D, mode: BelowGround): D {
  if (mode === 'all' || !drawing.lines.some(isBelowGround)) return drawing;
  const above = drawing.lines.filter((l) => !isBelowGround(l));
  if (mode === 'none') return { ...drawing, lines: above };
  return { ...drawing, lines: [...above, ...belowGroundOutline(drawing.lines)] };
}

/** Points this close are one, metres: the generator's lines meet to a fraction of a millimetre, and 1 mm is 0.01 mm on paper at 1:100. */
const SNAP = 1e-3;

interface Piece { a: Point2D; b: Point2D; source: BelowGroundLine | null }

/** The outer outline of the lines below the ground in `lines`, as lines below the ground. */
export function belowGroundOutline(lines: readonly DrawingLine[]): BelowGroundLine[] {
  const below = lines.filter(isBelowGround);
  if (below.length === 0) return [];
  // The ground line closes the parts at the top: they hang from it. Its own pieces are never drawn (the ground line is).
  const ground = lines.find((l) => l.entityId === -1 && l.ifcType === 'IfcSite' && l.line.start.y === l.line.end.y);
  const top = ground?.line.start.y ?? Math.max(...below.flatMap((l) => [l.line.start.y, l.line.end.y]));
  const xs = below.flatMap((l) => [l.line.start.x, l.line.end.x]);
  const pieces: Piece[] = [
    ...below.map((l) => ({ a: l.line.start, b: l.line.end, source: l })),
    { a: { x: Math.min(...xs), y: top }, b: { x: Math.max(...xs), y: top }, source: null },
  ];
  const { points, edges } = arrangement(pieces);
  const kept = outerEdges(points, edges);
  return chains(points, kept).map(({ from, to, source }) => downward({ ...source, line: { start: points[from], end: points[to] } }) as BelowGroundLine);
}

interface Edge { u: number; v: number; source: BelowGroundLine | null }

/** The pieces split where they cross or touch, their ends snapped together: the vertices and the edges between them. */
function arrangement(pieces: readonly Piece[]): { points: Point2D[]; edges: Edge[] } {
  const near = segmentGrid(pieces);
  const points: Point2D[] = [];
  const cells = new Map<string, number[]>();
  const cellOf = (v: number) => Math.floor(v / (SNAP * 2));
  const vertex = (p: Point2D): number => {
    const cx = cellOf(p.x), cy = cellOf(p.y);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of cells.get(`${cx + dx},${cy + dy}`) ?? []) if (Math.hypot(points[i].x - p.x, points[i].y - p.y) <= SNAP) return i;
      }
    }
    points.push(p);
    const k = `${cx},${cy}`;
    const c = cells.get(k);
    if (c) c.push(points.length - 1); else cells.set(k, [points.length - 1]);
    return points.length - 1;
  };
  const seen = new Map<string, number>();
  const edges: Edge[] = [];
  for (const piece of pieces) {
    const { a, b } = piece;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= SNAP) continue;
    const grown = { a: { x: Math.min(a.x, b.x) - SNAP, y: Math.min(a.y, b.y) - SNAP }, b: { x: Math.max(a.x, b.x) + SNAP, y: Math.max(a.y, b.y) + SNAP } };
    const ts = [0, 1];
    for (const other of near(grown)) if (other !== piece) ts.push(...cuts(a, b, other.a, other.b, len));
    ts.sort((x, y) => x - y);
    let prev = vertex(a);
    for (const t of ts.slice(1)) {
      const at = vertex({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      if (at === prev) continue;
      const key = prev < at ? `${prev}:${at}` : `${at}:${prev}`;
      // Two lines along one edge (a wall's face and the slab's under it) are one edge; a drawn line wins over the ground's.
      const known = seen.get(key);
      if (known === undefined) { seen.set(key, edges.length); edges.push({ u: prev, v: at, source: piece.source }); }
      else if (piece.source && !edges[known].source) edges[known].source = piece.source;
      prev = at;
    }
  }
  return { points, edges };
}

/** Parameters along a→b (length `len`) where c→d crosses it, or where c or d lies on it. */
function cuts(a: Point2D, b: Point2D, c: Point2D, d: Point2D, len: number): number[] {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y;
  const out: number[] = [];
  for (const p of [c, d]) {
    const t = ((p.x - a.x) * rx + (p.y - a.y) * ry) / (len * len);
    if (t > 0 && t < 1 && Math.abs((p.x - a.x) * ry - (p.y - a.y) * rx) / len <= SNAP) out.push(t);
  }
  const den = rx * sy - ry * sx;
  if (Math.abs(den) > 1e-12) {
    const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
    const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
    if (t > 0 && t < 1 && u >= -1e-9 && u <= 1 + 1e-9) out.push(t);
  }
  return out;
}

/**
 * The edges on the outside of each connected part: the half-edges are walked round the faces they bound (at each vertex the next
 * edge clockwise), a bounded face comes out counter-clockwise and each part's outside clockwise. A part whose outside lies inside
 * another part's is left out.
 */
function outerEdges(points: readonly Point2D[], edges: readonly Edge[]): Edge[] {
  const out = new Map<number, { to: number; edge: number; angle: number }[]>();
  edges.forEach((e, i) => {
    for (const [from, to] of [[e.u, e.v], [e.v, e.u]]) {
      const list = out.get(from) ?? [];
      list.push({ to, edge: i, angle: Math.atan2(points[to].y - points[from].y, points[to].x - points[from].x) });
      out.set(from, list);
    }
  });
  for (const list of out.values()) list.sort((p, q) => p.angle - q.angle);
  const walked = new Set<string>();
  const outsides: { ring: number[]; edges: Set<number> }[] = [];
  for (const [start, list] of out) {
    for (const first of list) {
      if (walked.has(`${start}>${first.to}`)) continue;
      const ring: number[] = [], used = new Set<number>();
      let [from, step] = [start, first];
      for (let guard = 0; guard <= edges.length * 2 && !walked.has(`${from}>${step.to}`); guard++) {
        walked.add(`${from}>${step.to}`);
        ring.push(from); used.add(step.edge);
        // At the far end, the edge next clockwise from the way back.
        const around = out.get(step.to)!;
        const back = around.findIndex((o) => o.to === from && o.edge === step.edge);
        const next = around[(back - 1 + around.length) % around.length];
        [from, step] = [step.to, next];
      }
      if (signedArea(ring.map((i) => points[i])) < 0) outsides.push({ ring, edges: used });
    }
  }
  const rings = outsides.map((o) => o.ring.map((i) => points[i]));
  const kept = new Set<number>();
  outsides.forEach((o, i) => {
    const p = points[o.ring[0]];
    if (!rings.some((r, j) => j !== i && insideRing(p, r))) for (const e of o.edges) kept.add(e);
  });
  return [...kept].map((i) => edges[i]).filter((e) => e.source !== null);
}

const signedArea = (ring: readonly Point2D[]): number => ring.reduce((s, a, i) => { const b = ring[(i + 1) % ring.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

function insideRing(p: Point2D, ring: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** `edges` joined end to end where two meet in a straight line at a vertex no other edge reaches, so a dash runs on along an edge split by a line inside. */
function chains(points: readonly Point2D[], edges: readonly Edge[]): { from: number; to: number; source: BelowGroundLine }[] {
  const at = new Map<number, number[]>();
  edges.forEach((e, i) => { for (const v of [e.u, e.v]) at.set(v, [...(at.get(v) ?? []), i]); });
  const straight = (v: number): boolean => {
    const two = at.get(v);
    if (two?.length !== 2) return false;
    const [e, f] = two.map((i) => edges[i]);
    const [p, q] = [e.u === v ? e.v : e.u, f.u === v ? f.v : f.u];
    const [o, a, b] = [points[v], points[p], points[q]];
    const cross = (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    return Math.abs(cross) <= SNAP * Math.hypot(b.x - a.x, b.y - a.y);
  };
  const done = new Set<number>();
  const out: { from: number; to: number; source: BelowGroundLine }[] = [];
  const extend = (v: number, edge: number): number => {
    let [end, last] = [v, edge];
    while (straight(end)) {
      const next = at.get(end)!.find((i) => i !== last)!;
      if (done.has(next)) break;
      done.add(next);
      const e = edges[next];
      [end, last] = [e.u === end ? e.v : e.u, next];
    }
    return end;
  };
  edges.forEach((e, i) => {
    if (done.has(i)) return;
    done.add(i);
    out.push({ from: extend(e.u, i), to: extend(e.v, i), source: e.source! });
  });
  return out;
}
