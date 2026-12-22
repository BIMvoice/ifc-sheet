/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An elevation keeps the triangles of the model that could cover one of its windows' or doors' boxes (`occluders`), and tested
 * every mesh and every triangle against every box: 0.6 s of a large model's 28-sheet set. The boxes are now found through a grid
 * (`box-finder.ts`). The triangles kept must be the same ones, in the same order, with the same numbers.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { occluders, STRIDE, type Box } from './pane-regions.js';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** The boxes of a facade's windows: `count` of them over 40 m by 30 m, each up to 2 m a side. */
function windows(count: number, seed: number): Box[] {
  const next = sequence(seed);
  return Array.from({ length: count }, () => {
    const x0 = next() * 40, y0 = next() * 30;
    return { x0, y0, x1: x0 + 0.2 + next() * 1.8, y1: y0 + 0.2 + next() * 1.8 };
  });
}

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
    expect(hash([occ.count, [...occ.tri.subarray(0, occ.count * STRIDE)], [...occ.owner.subarray(0, occ.count)]])).toBe('ce07255518406f92');
    const withGlass = occluders(meshes(8000, 41), plane, windows(6, 43), () => true, true);
    expect(hash([withGlass.count, [...withGlass.tri.subarray(0, withGlass.count * STRIDE)], [...withGlass.owner.subarray(0, withGlass.count)]])).toBe('e1e347fed3483332');
  });
});
