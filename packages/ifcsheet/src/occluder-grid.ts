/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The triangles in front of an elevation's doors, panes and symbols (`Occluders`, `pane-regions.ts`), found by where they lie.
 *
 * An elevation asks, for each of its doors (`doorsShown`), each pane and each symbol, which triangles in front could cover it
 * (`nearTriangles`), and then, for each point of a pane (up to 2,500) or along a symbol's lines, whether one of those covers the point
 * (`coveredAt`). Both read every triangle: every triangle kept in front of the doors or the windows, for each door, pane and symbol; every
 * near triangle, for each point. A CPU profile of a large model's issue put about 100 and 110 ms of its two elevation sheets' longest
 * tasks (300 and 246 ms) in the two.
 *
 * Here the triangles of one `Occluders` go into a grid over the boxes they were kept for, once, the first time it is asked, and a question
 * reads the cells its box reaches only. The near triangles of one pane or symbol go into a small grid over its box, and a point reads its
 * own cell only. The answers are the ones reading every triangle gives, in the same order: a triangle is taken by the same comparisons,
 * and two ranges that meet share a cell (the argument of `box-finder.ts`). What a grid cannot place is read for every question: a triangle
 * whose box has a coordinate that is not a number or is given the wrong way round, and one that spans a large part of the grid (the face
 * of a wall). A question whose box or point has a coordinate that is not a number reads every triangle, as before.
 *
 * A grid is kept with its `Occluders` and used again only for the same array of triangles and the same count. Triangles written over in
 * place would not be seen, and nothing writes to an `Occluders` once `occluders` has returned it.
 */

import type { Box, Occluders } from './pane-regions.js';

/** 13 numbers a triangle of `Occluders.tri`: corner x, y ×3, depth ×3, then its box (min x, min y, max x, max y). */
export const STRIDE = 13;
/** From this many triangles an `Occluders` is asked through a grid: under it, reading them all costs less than making one. */
export const GRID_FROM = 64;
/** From this many near triangles a pane's or symbol's points are tested through a grid of its own. */
export const NEAR_FROM = 16;
/** The most cells along one side of an `Occluders`' grid, and of a pane's or symbol's. */
const MAX_SIDE = 128;
const NEAR_SIDE = 16;
/** A triangle over more cells than this of an `Occluders`' grid is read for every question instead (the face of a wall, a slab). */
const WIDE = 64;

/** Cells over an extent: `nx` by `ny` from (`x0`, `y0`), each `sx` by `sy`. */
interface Cells { nx: number; ny: number; x0: number; y0: number; sx: number; sy: number }

/** The cell of a coordinate, kept inside the grid: what lies beyond the extent is in an outermost cell, in order still. */
const cellOf = (v: number, from: number, size: number, n: number): number => Math.min(n - 1, Math.max(0, Math.floor((v - from) / size)));

/**
 * Cells over the finite extent `x0..x1` by `y0..y1`, about `target` in all and near square, at most `most` a side. A side with no extent,
 * or one too small or too large to divide, has cells of 1, so no coordinate is divided by zero or by infinity.
 */
function cellsOver(x0: number, y0: number, x1: number, y1: number, target: number, most: number): Cells {
  const w = x1 - x0, h = y1 - y0;
  const side = (n: number) => Math.min(most, Math.max(1, Math.ceil(n)));
  const s = Math.sqrt((w * h) / target);
  const [nx, ny] = s > 0 && s < Infinity ? [side(w / s), side(h / s)] : [side(Math.sqrt(target)), side(Math.sqrt(target))];
  const size = (d: number, n: number) => (d / n > 0 && d / n < Infinity ? d / n : 1);
  return { nx, ny, x0, y0, sx: size(w, nx), sy: size(h, ny) };
}

/** Entries put into the cells their boxes reach, each cell's in the order given (`items[start[c]]` up to `items[start[c + 1]]`), and the ones read always. */
interface Buckets { cells: Cells; start: Int32Array; items: Int32Array; always: Int32Array }

/**
 * Entries `0..n - 1` of `T` (the triangle at `offsetOf(k)`) into `cells`. A box with a coordinate that is not a number, or given the wrong
 * way round, is placed in no cell and read always, as is one over more than `wide` cells.
 */
function bucket(T: Float64Array, n: number, offsetOf: (k: number) => number, cells: Cells, wide: number): Buckets {
  const { nx, ny, x0, y0, sx, sy } = cells;
  const span = new Int32Array(n * 4);
  const start = new Int32Array(nx * ny + 1);
  let always = 0;
  for (let k = 0; k < n; k++) {
    const o = offsetOf(k), s = k * 4;
    const bx0 = T[o + 9], by0 = T[o + 10], bx1 = T[o + 11], by1 = T[o + 12];
    if (!(bx0 <= bx1 && by0 <= by1)) { span[s] = -1; always++; continue; }
    const i0 = cellOf(bx0, x0, sx, nx), i1 = cellOf(bx1, x0, sx, nx), j0 = cellOf(by0, y0, sy, ny), j1 = cellOf(by1, y0, sy, ny);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > wide) { span[s] = -1; always++; continue; }
    span[s] = i0; span[s + 1] = i1; span[s + 2] = j0; span[s + 3] = j1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) start[j * nx + i + 1]++;
  }
  for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
  const items = new Int32Array(start[nx * ny]);
  const next = start.slice(0, nx * ny);
  const read = new Int32Array(always);
  let a = 0;
  for (let k = 0; k < n; k++) {
    const s = k * 4;
    if (span[s] < 0) { read[a++] = k; continue; }
    for (let j = span[s + 2]; j <= span[s + 3]; j++) for (let i = span[s]; i <= span[s + 1]; i++) items[next[j * nx + i]++] = k;
  }
  return { cells, start, items, always: read };
}

/** An `Occluders`' grid, what it was made from, and the last question that reached each triangle (so one in two cells is taken once). */
interface OccluderGrid extends Buckets { tri: Float64Array; count: number; seen: Int32Array; asked: number }

const grids = new WeakMap<Occluders, OccluderGrid>();

/** The finite extent the grid of `occ` is laid over: the boxes its triangles were kept for, else its triangles' own boxes. */
function extentOf(occ: Occluders): Box {
  const e = occ.extent;
  if (e && Number.isFinite(e.x0) && Number.isFinite(e.y0) && Number.isFinite(e.x1) && Number.isFinite(e.y1) && e.x0 <= e.x1 && e.y0 <= e.y1) return e;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let t = 0; t < occ.count; t++) {
    const o = t * STRIDE;
    for (const x of [occ.tri[o + 9], occ.tri[o + 11]]) if (Number.isFinite(x)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    for (const y of [occ.tri[o + 10], occ.tri[o + 12]]) if (Number.isFinite(y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  // No finite coordinate that way: any origin does (the cells of that side are then 1 wide, from 0).
  return { x0: x1 >= x0 ? x0 : 0, y0: y1 >= y0 ? y0 : 0, x1: x1 >= x0 ? x1 : 0, y1: y1 >= y0 ? y1 : 0 };
}

function gridOf(occ: Occluders): OccluderGrid {
  const kept = grids.get(occ);
  if (kept && kept.tri === occ.tri && kept.count === occ.count) return kept;
  const e = extentOf(occ);
  // About four triangles a cell.
  const cells = cellsOver(e.x0, e.y0, e.x1, e.y1, Math.max(1, occ.count / 4), MAX_SIDE);
  const grid = { ...bucket(occ.tri, occ.count, (t) => t * STRIDE, cells, WIDE), tri: occ.tri, count: occ.count, seen: new Int32Array(occ.count), asked: 0 };
  grids.set(occ, grid);
  return grid;
}

/** Whether triangle `t` of `occ` is one `nearTriangles` gives: the comparisons reading every triangle made, in their order. */
function isNear(occ: Occluders, t: number, box: Box, self: number, limit: number): boolean {
  const T = occ.tri, o = t * STRIDE;
  if (occ.owner[t] === self || T[o + 9] > box.x1 || T[o + 11] < box.x0 || T[o + 10] > box.y1 || T[o + 12] < box.y0) return false;
  return Math.min(T[o + 6], T[o + 7], T[o + 8]) < limit;
}

/** The offsets in `occ.tri` of the triangles not of `self` whose box meets `box` and that come nearer than `limit` somewhere, ascending. */
export function nearTriangles(occ: Occluders, box: Box, self: number, limit: number): number[] {
  const near: number[] = [];
  // A box with a coordinate that is not a number, or given the wrong way round, is no range of cells: every triangle is read.
  if (occ.count < GRID_FROM || !(box.x0 <= box.x1 && box.y0 <= box.y1)) {
    for (let t = 0; t < occ.count; t++) if (isNear(occ, t, box, self, limit)) near.push(t * STRIDE);
    return near;
  }
  const g = gridOf(occ);
  if (g.asked === 0x7fffffff) { g.seen.fill(0); g.asked = 0; }
  const asked = ++g.asked;
  for (let k = 0; k < g.always.length; k++) if (isNear(occ, g.always[k], box, self, limit)) near.push(g.always[k] * STRIDE);
  const { nx, ny, x0, y0, sx, sy } = g.cells;
  const i0 = cellOf(box.x0, x0, sx, nx), i1 = cellOf(box.x1, x0, sx, nx), j0 = cellOf(box.y0, y0, sy, ny), j1 = cellOf(box.y1, y0, sy, ny);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const c = j * nx + i;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const t = g.items[k];
        if (g.seen[t] === asked) continue;
        g.seen[t] = asked;
        if (isNear(occ, t, box, self, limit)) near.push(t * STRIDE);
      }
    }
  }
  // In the order reading every triangle gives.
  return near.sort((p, q) => p - q);
}

/** Whether the triangle at offset `o` of `T` covers (x, y) at a view depth in front of the view plane and nearer than `limit`. */
function covers(T: Float64Array, o: number, x: number, y: number, limit: number): boolean {
  if (x < T[o + 9] || x > T[o + 11] || y < T[o + 10] || y > T[o + 12]) return false;
  const ax = T[o], ay = T[o + 1], bx = T[o + 2], by = T[o + 3], cx = T[o + 4], cy = T[o + 5];
  const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(det) < 1e-12) return false;
  const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det;
  const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det;
  const w = 1 - u - v;
  if (u < 0 || v < 0 || w < 0) return false;
  const d = u * T[o + 6] + v * T[o + 7] + w * T[o + 8];
  return d >= 0 && d < limit;
}

/** Whether one of the `near` triangles (`nearTriangles`) covers (x, y) at a view depth in front of the view plane and nearer than `limit`. */
function coveredAt(occ: Occluders, near: readonly number[], x: number, y: number, limit: number): boolean {
  for (const o of near) if (covers(occ.tri, o, x, y, limit)) return true;
  return false;
}

/**
 * `coveredAt(occ, near, x, y, limit)` as a test of many points, most of them in `box` (the box `near` was found for): the near
 * triangles go into a grid over the box, and a point reads its own cell's.
 */
export function coverTest(occ: Occluders, near: readonly number[], box: Box, limit: number): (x: number, y: number) => boolean {
  const finite = Number.isFinite(box.x0) && Number.isFinite(box.y0) && Number.isFinite(box.x1) && Number.isFinite(box.y1);
  if (near.length < NEAR_FROM || !(finite && box.x0 <= box.x1 && box.y0 <= box.y1)) return (x, y) => coveredAt(occ, near, x, y, limit);
  const T = occ.tri;
  const cells = cellsOver(box.x0, box.y0, box.x1, box.y1, near.length, NEAR_SIDE);
  const { start, items, always } = bucket(T, near.length, (k) => near[k], cells, (cells.nx * cells.ny) / 4);
  const { nx, ny, x0, y0, sx, sy } = cells;
  return (x, y) => {
    // A point with a coordinate that is not a number is in no cell: every near triangle is read.
    if (Number.isNaN(x) || Number.isNaN(y)) return coveredAt(occ, near, x, y, limit);
    for (let k = 0; k < always.length; k++) if (covers(T, near[always[k]], x, y, limit)) return true;
    const c = cellOf(y, y0, sy, ny) * nx + cellOf(x, x0, sx, nx);
    for (let k = start[c]; k < start[c + 1]; k++) if (covers(T, near[items[k]], x, y, limit)) return true;
    return false;
  };
}
