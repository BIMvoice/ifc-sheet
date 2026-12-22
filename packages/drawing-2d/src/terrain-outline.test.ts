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

async function plan(meshes: MeshData[], includeHiddenLines = false): Promise<DrawingLine[]> {
  const generator = new Drawing2DGenerator();
  const config = createSectionConfig('y', 1.2, { projectionDepth: 10, scale: 100 });
  return (await generator.generate(meshes, config, { useGPU: false, includeHiddenLines })).lines;
}

/** A closed box of `ifcType`, every face wound outward. */
function box(expressId: number, ifcType: string, [x0, y0, z0]: P, [x1, y1, z1]: P): MeshData {
  const corner = (i: number): P => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  // Each face by its four corners in order round it.
  const faces = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
  const centre: P = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const triangles = faces.flatMap(([a, b, c, d]) => quad(corner(a), corner(b), corner(c), corner(d))).map(([a, b, c]): Triangle => {
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    return n.reduce((sum, v, k) => sum + v * (a[k] - centre[k]), 0) >= 0 ? [a, b, c] : [a, c, b];
  });
  return { ...site(triangles), expressId, ifcType };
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

  it('terrain draws its outline, not its triangles: a ground of about 60,000 triangles draws, and only its rim', async () => {
    // 173 x 173 cells of 0.5 m on a slope, no vertex shared. Its seen corners were once passed as arguments (`push(...faces)`),
    // which Node refuses from about 126,000 of them: the plan of any large site threw a RangeError.
    const cells = 173, size = 0.5, side = cells * size;
    const positions = new Float32Array(cells * cells * 18);
    let o = 0;
    const put = (x: number, z: number): void => { positions[o++] = x; positions[o++] = -2 + 0.02 * x; positions[o++] = z; };
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < cells; j++) {
        const x0 = i * size, z0 = j * size, x1 = x0 + size, z1 = z0 + size;
        put(x0, z0); put(x1, z0); put(x1, z1);
        put(x0, z0); put(x1, z1); put(x0, z1);
      }
    }
    const ground: MeshData = {
      expressId: 1, ifcType: 'IfcSite', positions, normals: new Float32Array(positions.length),
      indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), color: [1, 1, 1, 1],
    };
    expect(ground.indices.length / 3).toBeGreaterThan(59_000);
    const lines = await plan([ground]);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => onSquare(l, 0, 0, side, side))).toBe(true);
    expect(length(lines)).toBeCloseTo(4 * side, 2);
  }, 60_000);

  // Two patches of one ground, side by side, the second with its shared side split at the middle (a T-junction): the
  // patches share no whole edge there, so welding vertex to vertex left the side as the rim of each.
  const split = (rise: number): MeshData[] => {
    const y = -6;
    const left = site(quad([0, y, 0], [5, y, 0], [5, y, 10], [0, y, 10]));
    const far = y + rise;
    const right = site([[[5, y, 0], [10, far, 0], [5, y, 5]], [[5, y, 5], [10, far, 0], [10, far, 10]], [[5, y, 5], [10, far, 10], [5, y, 10]]]);
    return [left, right];
  };

  it('terrain draws its outline, not its triangles: no seam where two patches split their shared side differently', async () => {
    const lines = await plan(split(0));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(onSquare(l, 0, 0, 10, 10)).toBe(true);
    expect(length(lines)).toBeCloseTo(40, 3);
  });

  it('terrain draws its outline, not its triangles: a 40 degree fold along a side split differently is drawn once', async () => {
    const lines = await plan(split(5 * Math.tan((40 * Math.PI) / 180)));
    const fold = lines.filter((l) => !onSquare(l, 0, 0, 10, 10));
    for (const { line } of fold) {
      expect(line.start.x).toBeCloseTo(5, 3);
      expect(line.end.x).toBeCloseTo(5, 3);
    }
    expect(length(fold)).toBeCloseTo(10, 3);
    expect(length(lines)).toBeCloseTo(40 + 10, 3);
  });
});

describe('a wide terrain and the hidden lines of the building on it', () => {
  it('leaves the building its hidden and seen lines: the raster is laid over the building, not the plot', async () => {
    // A footing reaching 0.37 m out from under a slab: its outline is hidden under the slab and seen beyond it. The ground
    // is 220 m wide, 50 times the building, and lies under both, hiding nothing of them. With the hidden-line raster laid
    // over the ground too, a pixel was 0.2 m and the footing's lines changed from hidden to seen some 4 cm off the slab's edge.
    const building = [box(2, 'IfcSlab', [0, 0, 0], [4, 0.2, 4]), box(3, 'IfcFooting', [3, -1, 1], [4.37, -0.5, 2])];
    const ground = site(quad([-108, -5, -108], [112, -5, -108], [112, -5, 112], [-108, -5, 112]));
    const ofBuilding = (lines: DrawingLine[]) => lines.filter((l) => l.ifcType !== 'IfcSite').map(({ line, ifcType, visibility }) => {
      const ends = [[line.start.x, line.start.y], [line.end.x, line.end.y]].map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).sort();
      return `${ifcType} ${visibility} ${ends.join(' ')}`;
    }).sort();
    const alone = ofBuilding(await plan(building, true));
    expect(alone.some((l) => l.startsWith('IfcFooting hidden'))).toBe(true);
    expect(alone.some((l) => l.startsWith('IfcFooting visible'))).toBe(true);
    const onGround = await plan([...building, ground], true);
    expect(ofBuilding(onGround)).toEqual(alone);
    // And the ground beyond the raster is drawn, seen.
    const rim = onGround.filter((l) => l.ifcType === 'IfcSite');
    expect(rim.every((l) => l.visibility === 'visible' && onSquare(l, -108, -108, 112, 112))).toBe(true);
    expect(length(rim)).toBeCloseTo(4 * 220, 2);
  });
});
