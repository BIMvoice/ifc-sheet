/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import { Drawing2DGenerator, createSectionConfig } from './drawing-generator.js';
import type { DrawingLine } from './types.js';

type P = [number, number, number]; // x, height, z
type Triangle = [P, P, P];

/** A site mesh of separate triangles: no vertex is shared, as a file can supply them. */
function site(triangles: readonly Triangle[]): MeshData {
  const positions = Float32Array.from(triangles.flat(2));
  return {
    expressId: 1, ifcType: 'IfcSite', positions, normals: new Float32Array(positions.length),
    indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), color: [1, 1, 1, 1],
  };
}

const quad = (a: P, b: P, c: P, d: P): Triangle[] => [[a, b, c], [a, c, d]];

/** A 10 x 10 m ground in 2 m cells with the middle cell left out, at the height `y` gives. */
function ground(y: (x: number, z: number) => number): Triangle[] {
  const at = (x: number, z: number): P => [x, y(x, z), z];
  const out: Triangle[] = [];
  for (let x = 0; x < 10; x += 2) {
    for (let z = 0; z < 10; z += 2) {
      if (x === 4 && z === 4) continue;
      out.push(...quad(at(x, z), at(x + 2, z), at(x + 2, z + 2), at(x, z + 2)));
    }
  }
  return out;
}

async function plan(meshes: MeshData[]): Promise<DrawingLine[]> {
  const generator = new Drawing2DGenerator();
  const config = createSectionConfig('y', 1.2, { projectionDepth: 10, scale: 100 });
  return (await generator.generate(meshes, config, { useGPU: false, includeHiddenLines: false })).lines;
}

const length = (lines: DrawingLine[]) => lines.reduce((sum, { line }) => sum + Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y), 0);

/** Whether `l` runs along a side of the square from (`x0`, `y0`) to (`x1`, `y1`). */
function onSquare(l: DrawingLine, x0: number, y0: number, x1: number, y1: number): boolean {
  const { start, end } = l.line;
  const on = (a: number, b: number, at: number) => Math.abs(a - at) < 1e-3 && Math.abs(b - at) < 1e-3;
  const within = (p: { x: number; y: number }) => p.x > x0 - 1e-3 && p.x < x1 + 1e-3 && p.y > y0 - 1e-3 && p.y < y1 + 1e-3;
  return within(start) && within(end) && (on(start.x, end.x, x0) || on(start.x, end.x, x1) || on(start.y, end.y, y0) || on(start.y, end.y, y1));
}

describe('a plan draws a terrain by its outline, not its triangles', () => {
  for (const [name, y] of [
    ['flat', () => -0.5],
    ['gently sloped, its slope changing by a few degrees', (x: number, z: number) => -2 + 0.1 * x + 0.05 * Math.abs(z - 4)],
  ] as const) {
    it(`terrain draws its outline, not its triangles: ${name}`, async () => {
      const lines = await plan([site(ground(y))]);
      for (const l of lines) expect(onSquare(l, 0, 0, 10, 10) || onSquare(l, 4, 4, 6, 6)).toBe(true);
      expect(length(lines)).toBeCloseTo(40 + 8, 3);
    });
  }

  it('terrain draws its outline, not its triangles: a 40 degree fold between two halves is drawn', async () => {
    const rise = 5 * Math.tan((40 * Math.PI) / 180);
    const lines = await plan([site([
      ...quad([0, -6, 0], [5, -6, 0], [5, -6, 10], [0, -6, 10]),
      ...quad([5, -6, 0], [10, -6 + rise, 0], [10, -6 + rise, 10], [5, -6, 10]),
    ])]);
    const fold = lines.filter((l) => !onSquare(l, 0, 0, 10, 10));
    for (const { line } of fold) {
      expect(line.start.x).toBeCloseTo(5, 3);
      expect(line.end.x).toBeCloseTo(5, 3);
    }
    expect(length(fold)).toBeCloseTo(10, 3);
    expect(length(lines)).toBeCloseTo(40 + 10, 3);
  });

  it('terrain draws its outline, not its triangles: mitred slabs that make one ground draw no seam', async () => {
    // As AC20-FZK-Haus: four closed slabs, one mesh each, round a 12 x 10 m hole in an 18 x 16 m plot.
    const outer: [number, number][] = [[-3, -3], [15, -3], [15, 13], [-3, 13]];
    const inner: [number, number][] = [[0, 0], [12, 0], [12, 10], [0, 10]];
    const slab = (side: number): MeshData => {
      const next = (side + 1) % 4;
      const corners = [outer[side], outer[next], inner[next], inner[side]];
      const top = corners.map(([x, z]): P => [x, -0.5, z]);
      const under = corners.map(([x, z]): P => [x, -1.5, z]);
      const faces = [...quad(top[0], top[1], top[2], top[3]), ...quad(under[0], under[1], under[2], under[3])];
      for (let i = 0; i < 4; i++) faces.push(...quad(top[i], top[(i + 1) % 4], under[(i + 1) % 4], under[i]));
      // Wind every face of the convex slab outward.
      const centre = [0, 1, 2].map((k) => [...top, ...under].reduce((sum, p) => sum + p[k], 0) / 8);
      return site(faces.map(([a, b, c]): Triangle => {
        const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const out = n.reduce((sum, v, k) => sum + v * (a[k] - centre[k]), 0);
        return out >= 0 ? [a, b, c] : [a, c, b];
      }));
    };
    const lines = await plan([0, 1, 2, 3].map(slab));
    for (const l of lines) expect(onSquare(l, -3, -3, 15, 13) || onSquare(l, 0, 0, 12, 10)).toBe(true);
    expect(length(lines)).toBeCloseTo(68 + 44, 3);
  });
});
