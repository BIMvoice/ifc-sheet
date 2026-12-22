/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The triangles in front of an elevation's doors, panes and symbols are found through grids (`occluder-grid.ts`): the near triangles of
 * a box through a grid of the whole `Occluders`, and whether a point is covered through a grid of one box's near triangles. Both must
 * answer as reading every triangle did (the code before, copied below): the same offsets in the same order, the same yes or no.
 *
 * The triangles lie on a lattice of half a metre, so many lie exactly on the edges of cells; some have no area; some boxes have a
 * coordinate that is not a number, are given the wrong way round or reach infinity; and the boxes and points asked about lie inside the
 * grid and outside it. A grid that loses a triangle turns these red: asked one cell short (`i1 - 1` in `nearTriangles`), a box within one
 * column of cells reads no cell at all, and a triangle is no longer found from its own box.
 */

import { describe, expect, it } from 'vitest';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { coverTest, GRID_FROM, NEAR_FROM, nearTriangles, STRIDE } from './occluder-grid.js';
import type { Box, Occluders } from './pane-regions.js';

/** `nearTriangles` before the grid (`pane-regions.ts`): every triangle read. */
function nearBefore(occ: Occluders, box: Box, self: number, limit: number): number[] {
  const near: number[] = [];
  for (let t = 0; t < occ.count; t++) {
    const o = t * STRIDE;
    if (occ.owner[t] === self || occ.tri[o + 9] > box.x1 || occ.tri[o + 11] < box.x0 || occ.tri[o + 10] > box.y1 || occ.tri[o + 12] < box.y0) continue;
    if (Math.min(occ.tri[o + 6], occ.tri[o + 7], occ.tri[o + 8]) < limit) near.push(o);
  }
  return near;
}

/** `coveredAt` before the grid (`pane-regions.ts`): every near triangle read. */
function coveredBefore(occ: Occluders, near: readonly number[], x: number, y: number, limit: number): boolean {
  const T = occ.tri;
  for (const o of near) {
    if (x < T[o + 9] || x > T[o + 11] || y < T[o + 10] || y > T[o + 12]) continue;
    const ax = T[o], ay = T[o + 1], bx = T[o + 2], by = T[o + 3], cx = T[o + 4], cy = T[o + 5];
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(det) < 1e-12) continue;
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det;
    const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det;
    const w = 1 - u - v;
    if (u < 0 || v < 0 || w < 0) continue;
    const d = u * T[o + 6] + v * T[o + 7] + w * T[o + 8];
    if (d >= 0 && d < limit) return true;
  }
  return false;
}

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** A number on the lattice of half a metre, from `from` to `to`. */
const latticeOf = (next: () => number) => (from: number, to: number): number => from + Math.floor(next() * ((to - from) * 2 + 1)) / 2;

const PLANE = { axis: 'z', position: 0, flipped: false } as unknown as SectionPlaneConfig;
/** 64 m a side: with 4,000 triangles the grid has 32 cells a side of 2 m, so the lattice lies on their edges. */
const FACADE: Box = { x0: 0, y0: 0, x1: 64, y1: 64 };

interface Made { odd?: boolean; extent?: Box }

/**
 * `count` triangles over the facade and a little past it, of 37 owners, at depths from -2 to 10 m. Most are small with their corners on
 * the lattice; some have no area (one point, or three on a line); some are a few metres; a few span much of the facade (more cells than
 * the grid places, so they are read for every box); some are off the lattice. With `odd`,
 * some boxes have a coordinate that is not a number, are given the wrong way round or reach infinity, and some depths are not numbers.
 */
function triangles(count: number, seed: number, made: Made = {}): Occluders {
  const next = sequence(seed);
  const lattice = latticeOf(next);
  const tri = new Float64Array(count * STRIDE);
  const owner = new Int32Array(count);
  for (let t = 0; t < count; t++) {
    const o = t * STRIDE;
    const kind = next();
    const x = lattice(-4, 68), y = lattice(-4, 68);
    const c = kind < 0.6 ? [x, y, x + lattice(0, 2), y + lattice(-1, 2), x + lattice(-1, 2), y + lattice(0, 2)]
      : kind < 0.65 ? [x, y, x, y, x, y]
      : kind < 0.7 ? [x, y, x + 1, y + 0.5, x + 2, y + 1]
      : kind < 0.73 ? [x, y, x + lattice(2, 8), y + lattice(-2, 3), x + lattice(-2, 3), y + lattice(2, 8)]
      : kind < 0.735 ? [x, y, x + lattice(5, 60), y + lattice(-5, 20), x + lattice(-5, 20), y + lattice(5, 60)]
      : [x + next(), y + next(), x + next() * 3, y + next(), x + next(), y + next() * 3];
    for (let k = 0; k < 6; k++) tri[o + k] = c[k];
    for (let k = 6; k < 9; k++) tri[o + k] = -2 + next() * 12;
    tri[o + 9] = Math.min(c[0], c[2], c[4]); tri[o + 10] = Math.min(c[1], c[3], c[5]);
    tri[o + 11] = Math.max(c[0], c[2], c[4]); tri[o + 12] = Math.max(c[1], c[3], c[5]);
    if (made.odd) {
      const odd = next();
      if (odd < 0.03) tri[o + 9 + Math.floor(next() * 4)] = NaN;
      else if (odd < 0.06) { const a = tri[o + 9]; tri[o + 9] = tri[o + 11]; tri[o + 11] = a; }
      else if (odd < 0.09) tri[o + (next() < 0.5 ? 9 : 10)] = -Infinity;
      else if (odd < 0.12) tri[o + (next() < 0.5 ? 11 : 12)] = Infinity;
      else if (odd < 0.14) tri[o + 6 + Math.floor(next() * 3)] = NaN;
    }
    owner[t] = 1 + (t % 37);
  }
  return { tri, count, owner, plane: PLANE, ...(made.extent ? { extent: made.extent } : {}) };
}

interface Question { box: Box; self: number; limit: number }

/**
 * Boxes to ask about: the size of a pane, on the lattice or off it, over the facade and past it; as wide as the facade; a point; a
 * triangle's own box; far outside; given the wrong way round; with a coordinate that is not a number or is infinite.
 */
function questions(occ: Occluders, count: number, seed: number): Question[] {
  const next = sequence(seed);
  const lattice = latticeOf(next);
  return Array.from({ length: count }, (): Question => {
    const kind = next();
    let box: Box;
    if (kind < 0.35) { const x0 = lattice(-10, 74), y0 = lattice(-10, 74); box = { x0, y0, x1: x0 + lattice(0, 3), y1: y0 + lattice(0, 3) }; }
    else if (kind < 0.45) { const x0 = -20 + next() * 100, y0 = -20 + next() * 100; box = { x0, y0, x1: x0 + next() * 4, y1: y0 + next() * 4 }; }
    else if (kind < 0.5) box = { x0: lattice(-10, 10), y0: lattice(-10, 60), x1: lattice(54, 80), y1: lattice(60, 80) };
    else if (kind < 0.55) { const x = lattice(-4, 68), y = lattice(-4, 68); box = { x0: x, y0: y, x1: x, y1: y }; }
    else if (kind < 0.75) { const o = Math.floor(next() * occ.count) * STRIDE; box = { x0: occ.tri[o + 9], y0: occ.tri[o + 10], x1: occ.tri[o + 11], y1: occ.tri[o + 12] }; }
    else if (kind < 0.8) { const x0 = next() < 0.5 ? -300 : 200, y0 = lattice(-10, 74); box = { x0, y0, x1: x0 + 50, y1: y0 + 2 }; }
    else if (kind < 0.85) { const x0 = lattice(0, 64), y0 = lattice(0, 64); box = { x0: x0 + 2, y0, x1: x0, y1: y0 + (next() < 0.5 ? -2 : 2) }; }
    else if (kind < 0.9) { const x0 = lattice(0, 64), y0 = lattice(0, 64); box = { x0, y0, x1: x0 + 2, y1: y0 + 2 }; box[(['x0', 'y0', 'x1', 'y1'] as const)[Math.floor(next() * 4)]] = NaN; }
    else { const x0 = lattice(0, 64), y0 = lattice(0, 64); box = { x0: next() < 0.5 ? -Infinity : x0, y0, x1: next() < 0.5 ? Infinity : x0 + 2, y1: next() < 0.3 ? Infinity : y0 + 2 }; }
    const self = next() < 0.3 ? 1 + Math.floor(next() * 37) : -1;
    const limit = next() < 0.2 ? Infinity : next() < 0.05 ? -Infinity : -2 + next() * 14;
    return { box, self, limit };
  });
}

describe('the triangles in front of a box, found through a grid', () => {
  it('are the ones reading every triangle finds, in the same order, for every box asked about', () => {
    const sets: [string, Occluders][] = [
      ['on the lattice, the grid over the facade', triangles(4000, 3, { extent: FACADE })],
      ['the grid over the triangles themselves', triangles(4000, 5)],
      ['boxes not numbers, reversed or infinite', triangles(3000, 7, { odd: true, extent: FACADE })],
      ['most triangles past the grid', triangles(3000, 11, { extent: { x0: 20, y0: 20, x1: 40, y1: 30 } })],
      ['an extent that is not a number', triangles(1000, 13, { odd: true, extent: { x0: NaN, y0: 0, x1: 64, y1: 64 } })],
      ['too few for a grid', triangles(GRID_FROM - 1, 17)],
    ];
    for (const [name, occ] of sets) {
      let wrong = 0, found = 0, none = 0, first = '';
      for (const q of questions(occ, 3000, occ.count + 1)) {
        const expected = nearBefore(occ, q.box, q.self, q.limit);
        const got = nearTriangles(occ, q.box, q.self, q.limit);
        if (expected.length > 0) found++; else none++;
        if (got.length !== expected.length || got.some((o, i) => o !== expected[i])) {
          wrong++;
          first ||= `${JSON.stringify(q)}: ${got.length} found, ${expected.length} expected`;
        }
      }
      expect(wrong, `${name}: ${first}`).toBe(0);
      // A real test: some boxes find triangles and some find none.
      expect(found, name).toBeGreaterThan(300);
      expect(none, name).toBeGreaterThan(30);
    }
  });

  it('finds every triangle from its own box', () => {
    const occ = triangles(4000, 19, { extent: FACADE });
    expect(occ.count).toBeGreaterThanOrEqual(GRID_FROM);
    let missing = 0;
    for (let t = 0; t < occ.count; t++) {
      const o = t * STRIDE;
      const box = { x0: occ.tri[o + 9], y0: occ.tri[o + 10], x1: occ.tri[o + 11], y1: occ.tri[o + 12] };
      if (!nearTriangles(occ, box, -1, Infinity).includes(o)) missing++;
    }
    expect(missing).toBe(0);
  });
});

describe('whether a point is covered, through a grid of the near triangles', () => {
  it('is what reading every near triangle says, at points on the corners and edges of triangles and cells, outside the box, and odd', () => {
    let wrong = 0, covered = 0, free = 0, gridded = 0, first = '';
    for (const occ of [triangles(4000, 23, { extent: FACADE }), triangles(3000, 29, { odd: true, extent: FACADE })]) {
      const next = sequence(occ.count + 31);
      const lattice = latticeOf(next);
      for (let q = 0; q < 150; q++) {
        const x0 = lattice(-2, 62), y0 = lattice(-2, 62);
        const box = { x0, y0, x1: x0 + lattice(1, 6), y1: y0 + lattice(1, 6) };
        const limit = next() < 0.2 ? Infinity : 2 + next() * 10;
        const self = next() < 0.3 ? 1 + Math.floor(next() * 37) : -1;
        const near = nearBefore(occ, box, self, limit);
        if (near.length >= NEAR_FROM) gridded++;
        const test = coverTest(occ, near, box, limit);
        // A quarter-metre lattice over the box and a metre round it, points off it, and points that are not numbers or are infinite.
        const points: [number, number][] = [];
        for (let x = box.x0 - 1; x <= box.x1 + 1; x += 0.25) for (let y = box.y0 - 1; y <= box.y1 + 1; y += 0.25) points.push([x, y]);
        for (let k = 0; k < 40; k++) points.push([box.x0 - 1 + next() * (box.x1 - box.x0 + 2), box.y0 - 1 + next() * (box.y1 - box.y0 + 2)]);
        points.push([NaN, box.y0], [box.x0, NaN], [Infinity, box.y0], [-Infinity, box.y1], [box.x0, Infinity], [1e9, -1e9]);
        for (const [x, y] of points) {
          const expected = coveredBefore(occ, near, x, y, limit);
          if (expected) covered++; else free++;
          if (test(x, y) !== expected) { wrong++; first ||= `${JSON.stringify({ box, limit, self, x, y })}: ${expected} expected`; }
        }
      }
    }
    expect(wrong, first).toBe(0);
    // A real test: many boxes go through the grid, and points are both covered and free.
    expect(gridded).toBeGreaterThan(30);
    expect(covered).toBeGreaterThan(2000);
    expect(free).toBeGreaterThan(2000);
  });
});
