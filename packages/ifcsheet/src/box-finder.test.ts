/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An elevation keeps the triangles of the model that could cover one of its windows' or doors' boxes (`occluders`), and tested
 * every mesh and every triangle against every box: 0.6 s of a large model's 28-sheet set. The boxes are now found through a grid
 * (`box-finder.ts`). The finder must say exactly what the test against every box says, for any rectangle, and the triangles an
 * elevation keeps must be the same ones in the same order.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { boxFinder, type FoundBox } from './box-finder.js';
import { occluders, STRIDE } from './pane-regions.js';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** The test the finder stands in for: every box, with the comparisons `occluders` made. */
const everyBox = (boxes: readonly FoundBox[], x0: number, y0: number, x1: number, y1: number) => boxes.some((b) => x0 <= b.x1 && x1 >= b.x0 && y0 <= b.y1 && y1 >= b.y0);

/** How many of `count` rectangles the finder and the test against every box answer differently for. */
function disagreements(boxes: readonly FoundBox[], count: number, seed: number, special: readonly number[] = []): number {
  const next = sequence(seed);
  const meets = boxFinder(boxes);
  const pick = () => (special.length && next() < 0.15 ? special[Math.floor(next() * special.length)] : -30 + next() * 100);
  let wrong = 0, met = 0;
  for (let i = 0; i < count; i++) {
    const x0 = pick(), y0 = pick();
    // Mostly small, as a triangle is; some as wide as a facade; some given the wrong way round.
    const size = next() < 0.9 ? next() * 0.5 : next() * 80;
    const x1 = next() < 0.03 ? x0 - size : x0 + size * next(), y1 = next() < 0.03 ? y0 - size : y0 + size * next();
    const expected = everyBox(boxes, x0, y0, x1, y1);
    if (expected) met++;
    if (meets(x0, y0, x1, y1) !== expected) wrong++;
  }
  // The rectangles must be a real test: some meet a box and some meet none.
  expect(met).toBeGreaterThan(0);
  expect(met).toBeLessThan(count);
  return wrong;
}

/** The boxes of a facade's windows: `count` of them over 40 m by 30 m, each up to 2 m a side. */
function windows(count: number, seed: number): FoundBox[] {
  const next = sequence(seed);
  return Array.from({ length: count }, () => {
    const x0 = next() * 40, y0 = next() * 30;
    return { x0, y0, x1: x0 + 0.2 + next() * 1.8, y1: y0 + 0.2 + next() * 1.8 };
  });
}

describe('the finder of the boxes a rectangle meets', () => {
  it('answers as the test against every box does, for a facade of windows', () => {
    expect(disagreements(windows(600, 3), 200000, 9)).toBe(0);
  });

  it('answers the same for a few boxes, for one, and for none', () => {
    expect(disagreements(windows(5, 4), 20000, 2)).toBe(0);
    expect(disagreements(windows(1, 6), 20000, 8)).toBe(0);
    expect(boxFinder([])(0, 0, 1, 1)).toBe(false);
  });

  it('answers the same for boxes on one line, at one point, as large as the plan, and given the wrong way round', () => {
    const next = sequence(21);
    const onALine: FoundBox[] = Array.from({ length: 40 }, () => { const x0 = next() * 40; return { x0, y0: 5, x1: x0 + 1, y1: 5 }; });
    const atAPoint: FoundBox[] = Array.from({ length: 12 }, () => ({ x0: 7, y0: 7, x1: 7, y1: 7 }));
    const wide: FoundBox[] = [...windows(30, 13), { x0: -1e6, y0: 12, x1: 1e6, y1: 12.5 }, { x0: 20, y0: -1e9, x1: 20.5, y1: 1e9 }];
    const reversed: FoundBox[] = windows(60, 17).map((b, i) => (i % 3 === 0 ? { x0: b.x1, y0: b.y0, x1: b.x0, y1: b.y1 } : i % 3 === 1 ? { x0: b.x0, y0: b.y1, x1: b.x1, y1: b.y0 } : b));
    expect(disagreements(onALine, 50000, 1, [5])).toBe(0);
    expect(disagreements(atAPoint, 50000, 2, [7])).toBe(0);
    expect(disagreements(wide, 50000, 3)).toBe(0);
    expect(disagreements(reversed, 50000, 4)).toBe(0);
  });

  it('answers the same where a coordinate is infinite or not a number, of a box or of the rectangle', () => {
    const odd: FoundBox[] = [
      ...windows(40, 19),
      { x0: -Infinity, y0: 3, x1: Infinity, y1: 4 }, { x0: 50, y0: 50, x1: Infinity, y1: Infinity }, { x0: NaN, y0: 0, x1: 100, y1: 100 }, { x0: 0, y0: 0, x1: 100, y1: NaN },
    ];
    expect(disagreements(odd, 80000, 5, [Infinity, -Infinity, NaN, 3.5, 60])).toBe(0);
    const unbounded: FoundBox[] = Array.from({ length: 10 }, () => ({ x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity }));
    expect(boxFinder(unbounded)(1, 1, 2, 2)).toBe(true);
    expect(boxFinder(unbounded)(NaN, 1, 2, 2)).toBe(false);
  });
});

describe('the triangles an elevation keeps in front of its windows', () => {
  const plane = { axis: 'z', position: 0, flipped: false } as SectionPlaneConfig;

  /** A model's worth of small meshes over a facade and beside it: slabs of two triangles at a depth, some with an origin. */
  function meshes(count: number, seed: number): MeshData[] {
    const next = sequence(seed);
    return Array.from({ length: count }, (_, i) => {
      const x0 = -20 + next() * 80, y0 = -10 + next() * 50, w = 0.05 + next() * (next() < 0.9 ? 1.5 : 30), h = 0.05 + next() * (next() < 0.9 ? 1.5 : 20), z = -12 + next() * 16;
      const origin = next() < 0.3 ? [x0, y0, z] : [0, 0, 0];
      const at = (x: number, y: number, d: number) => [x - origin[0], y - origin[1], d - origin[2]];
      return {
        expressId: 1 + (i % 700), ifcType: next() < 0.1 ? 'IFCWINDOW' : 'IFCSLAB', color: [0.8, 0.8, 0.8, next() < 0.1 ? 0.4 : 1],
        positions: new Float32Array([...at(x0, y0, z), ...at(x0 + w, y0, z), ...at(x0 + w, y0 + h, z + next()), ...at(x0, y0 + h, z)]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]), normals: new Float32Array(12), ...(origin[0] !== 0 ? { origin } : {}),
      } as unknown as MeshData;
    });
  }

  it('are the same triangles in the same order', () => {
    const boxes = windows(500, 31);
    const occ = occluders(meshes(30000, 37), plane, boxes, (m) => m.expressId % 11 !== 0);
    expect(occ.count).toBeGreaterThan(100);
    // Taken with the test against every box (before this change), on these meshes and boxes.
    expect(hash([occ.count, [...occ.tri.subarray(0, occ.count * STRIDE)], [...occ.owner.subarray(0, occ.count)]])).toBe('PINNED');
    const withGlass = occluders(meshes(8000, 41), plane, windows(6, 43), () => true, true);
    expect(hash([withGlass.count, [...withGlass.tri.subarray(0, withGlass.count * STRIDE)], [...withGlass.owner.subarray(0, withGlass.count)]])).toBe('PINNED');
  });
});
