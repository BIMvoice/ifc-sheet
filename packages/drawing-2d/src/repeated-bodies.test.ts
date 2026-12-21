/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A body mapped many times is outlined, and its own surface read, once (#913): 90,000 parts of 65 bodies took minutes a
 * set because every copy was drawn on its own. The drawing is the one every copy drawn on its own gives.
 */

import { describe, expect, it, vi } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import { Drawing2DGenerator } from './drawing-generator.js';
import type { Drawing2D, DrawingLine, SectionAxis, SectionConfig } from './types.js';
import { projectTo2D } from './math.js';
import { RepeatedBodies } from './repeated-bodies.js';

const work = vi.hoisted(() => ({ surfaces: 0 }));
vi.mock('./face-grid.js', async (original) => {
  const real = await original<typeof import('./face-grid.js')>();
  return { ...real, projectMesh: (...args: Parameters<typeof real.projectMesh>) => { work.surfaces++; return real.projectMesh(...args); } };
});

type Point = [number, number, number];

/** A closed tube standing at `at` (its top `top` times as wide), turned about the vertical, as the mesher writes it: f32 about an origin of its own. */
function part(expressId: number, at: Point, turn: number, { r, h, sides, top = 1 }: { r: number; h: number; sides: number; top?: number }, options: { own?: boolean; stretch?: number } = {}): MeshData {
  const origin = at.map((c) => Math.round(c * 65536) / 65536) as Point;
  const points: Point[] = [];
  for (const y of [0, h]) {
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides + turn;
      const wide = r * (y > 0 ? top : 1);
      const written = (c: number) => Math.round(c * 1e9) / 1e9; // as a file writes it
      points.push([at[0] + written(wide * Math.cos(a) * (options.stretch ?? 1)), at[1] + y, at[2] + written(wide * 0.7 * Math.sin(a))]);
    }
  }
  points.push([at[0], at[1], at[2]], [at[0], at[1] + h, at[2]]);
  const triangles: number[][] = [];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    triangles.push([i, j, sides + j], [i, sides + j, sides + i], [2 * sides, j, i], [2 * sides + 1, sides + i, sides + j]);
  }
  // The same triangles, one listed as many more times as tells this part from every other: the same drawing, no copy.
  if (options.own) for (let i = 0; i < expressId; i++) triangles.push(triangles[0]);
  return {
    expressId, ifcType: 'IfcBuildingElementProxy', modelIndex: 0, origin,
    positions: new Float32Array(points.flatMap((p) => [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]])),
    normals: new Float32Array(points.length * 3), indices: new Uint32Array(triangles.flat()), color: [1, 1, 1, 1],
  };
}

const POST = { r: 0.05, h: 1.6, sides: 16 };
/** A cone the plan's cut is above, except where the prop stands higher: there it runs through the slope. */
const FOOT = { r: 0.1, h: 0.9, sides: 12, top: 0.6 };
const PLATE = { r: 0.12, h: 0.01, sides: 12 };

/** 50 props of three parts in rows, a fifth of them turned, a fifth of them standing 1 m higher; `own`: no part a copy of another. */
function props(own: boolean): MeshData[] {
  const meshes: MeshData[] = [];
  for (let i = 0; i < 50; i++) {
    const x = (i % 10) * 0.83, z = -0.3 - Math.floor(i / 10) * 0.61 - (i % 7) * 0.013, y = i % 5 === 1 ? 1 : 0;
    const turn = i % 5 === 2 ? 0.4 : 0;
    meshes.push(part(3 * i + 1, [x, y, z], turn, POST, { own }), part(3 * i + 2, [x, y, z], turn, FOOT, { own }), part(3 * i + 3, [x, y + POST.h, z], turn, PLATE, { own }));
  }
  return meshes;
}

/** The convex hull of what a mesh covers, as `meshOutline2d` gives it: every part here is convex. */
function outlines() {
  const calls: number[] = [];
  const provider = (mesh: MeshData, axis: SectionAxis, flipped: boolean) => {
    calls.push(mesh.expressId);
    const o = mesh.origin ?? [0, 0, 0];
    const k = { x: 0, y: 1, z: 2 }[axis];
    let axisMin = Infinity, axisMax = -Infinity;
    const uv: [number, number][] = [];
    for (const i of mesh.indices) {
      const p = [0, 1, 2].map((c) => Math.fround(mesh.positions[i * 3 + c] + o[c]));
      axisMin = Math.min(axisMin, p[k]); axisMax = Math.max(axisMax, p[k]);
      const q = projectTo2D({ x: p[0], y: p[1], z: p[2] }, axis, flipped);
      uv.push([q.x, q.y]);
    }
    uv.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (points: [number, number][]) => {
      const chain: [number, number][] = [];
      for (const p of points) {
        while (chain.length > 1) {
          const [a, b] = chain.slice(-2);
          if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-6) break;
          chain.pop();
        }
        chain.push(p);
      }
      return chain.slice(0, -1);
    };
    return { contours: [[...half(uv), ...half([...uv].reverse())].flat()], axisMin, axisMax };
  };
  return { calls, provider };
}

const elevation: SectionConfig = {
  plane: { axis: 'z', position: -0.31, flipped: false }, // through the first row
  projectionDepth: 20, projectionBelowDepth: 20, projectionAboveDepth: 0.001, includeHiddenLines: true, creaseAngle: 30, scale: 100,
};
const plan: SectionConfig = {
  plane: { axis: 'y', position: 1.2, flipped: false }, clipProjectionBands: true,
  projectionDepth: 1.2, projectionBelowDepth: 1.2, projectionAboveDepth: 2, includeHiddenLines: true, creaseAngle: 30, scale: 100,
};

async function draw(meshes: MeshData[], config: SectionConfig): Promise<{ drawing: Drawing2D; outlined: number; surfaces: number }> {
  const { calls, provider } = outlines();
  work.surfaces = 0;
  const generator = new Drawing2DGenerator();
  await generator.initialize();
  const drawing = await generator.generate(meshes, config, { useGPU: false, outlineProvider: provider });
  return { drawing, outlined: calls.length, surfaces: work.surfaces };
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-5;
const sameLine = (a: DrawingLine, b: DrawingLine) => a.entityId === b.entityId && a.visibility === b.visibility && a.category === b.category
  && Math.abs(a.depth - b.depth) < 1e-5
  && ((near(a.line.start, b.line.start) && near(a.line.end, b.line.end)) || (near(a.line.start, b.line.end) && near(a.line.end, b.line.start)));

describe('a repeated body is drawn once (#913)', () => {
  for (const [name, config, visible, hidden] of [['an elevation', elevation, 150, 150], ['a plan', plan, 500, 200]] as const) {
    it(`${name} outlines each body once and reads its surface once, and is the drawing of every copy drawn on its own`, async () => {
      const shared = await draw(props(false), config);
      const alone = await draw(props(true), config);
      expect(alone.outlined).toBeGreaterThanOrEqual(150);
      expect(alone.surfaces).toBeGreaterThan(32);
      // Three parts, turned or not, at two heights, in two bands at most; the ten feet cut through their slope are outlined on their own.
      expect(shared.outlined).toBeLessThanOrEqual(config === plan ? 18 + 20 : 6);
      expect(shared.surfaces).toBeLessThan(alone.surfaces / 2);

      expect(shared.drawing.cutPolygons).toHaveLength(alone.drawing.cutPolygons.length);
      expect(shared.drawing.lines.filter((l) => l.visibility === 'visible').length).toBeGreaterThan(visible);
      expect(shared.drawing.lines.filter((l) => l.visibility === 'hidden').length).toBeGreaterThan(hidden);
      expect(shared.drawing.lines).toHaveLength(alone.drawing.lines.length);
      const unmatched = new Map<number, DrawingLine[]>();
      for (const line of alone.drawing.lines) unmatched.set(line.entityId, [...(unmatched.get(line.entityId) ?? []), line]);
      for (const line of shared.drawing.lines) {
        const left = unmatched.get(line.entityId) ?? [];
        const at = left.findIndex((other) => sameLine(line, other));
        expect(at, `a line of #${line.entityId}`).toBeGreaterThanOrEqual(0);
        left.splice(at, 1);
      }
    }, 30_000);
  }

  it('takes a mesh for a copy only when every vertex is moved alike to within f32 rounding', () => {
    const bodies = new RepeatedBodies();
    const first = part(1, [3.1, 0, 2.2], 0, POST);
    expect(bodies.place(first).body.mesh).toBe(first);

    const copy = bodies.place(part(2, [17.77, 0, -8.36], 0, POST));
    expect(copy.body.mesh).toBe(first);
    expect(copy.offset.x).toBeCloseTo(14.67, 5);
    expect(copy.offset.y).toBe(0);
    expect(copy.offset.z).toBeCloseTo(-10.56, 5);

    const nudged = part(3, [5, 0, 5], 0, POST);
    nudged.positions[31] += 1e-5; // below the key's grid, above the rounding
    const triangles = part(4, [5, 0, 5], 0, POST);
    [triangles.indices[0], triangles.indices[1]] = [triangles.indices[1], triangles.indices[0]];
    const others = [nudged, triangles, part(5, [5, 0, 5], 0.1, POST), part(6, [5, 0, 5], 0, POST, { stretch: -1 }), part(7, [5, 0, 5], 0, POST, { stretch: 1.001 })];
    for (const other of others) expect(bodies.place(other).body.mesh).toBe(other);
  });

  it('with an axis, takes a mesh for a copy only at the very same place along it', () => {
    const bodies = new RepeatedBodies({ level: 'y' });
    const first = part(1, [3.1, 0, 2.2], 0, POST);
    bodies.place(first);
    expect(bodies.place(part(2, [17.77, 0, -8.36], 0, POST)).body.mesh).toBe(first);
    const higher = part(3, [17.77, 0.4, -8.36], 0, POST);
    expect(bodies.place(higher).body.mesh).toBe(higher);
    expect(bodies.place(part(4, [5, 0.4, 5], 0, POST)).body.mesh).toBe(higher);
    const rounded = part(5, [5, 0, 5], 0, POST);
    rounded.positions[52] += 2e-7; // within the rounding of 1.6 m
    expect(bodies.place(rounded).body.mesh).toBe(rounded);
  });

  it('with axes to round alike along, takes no mesh for a copy whose vertices may fall on one f32 coordinate here and on two there', () => {
    const close = (id: number, x: number): MeshData => {
      const mesh = part(id, [x, 0, 0], 0, POST);
      mesh.positions[3] = mesh.positions[0] - 4e-8; // two vertices 40 nm apart
      return mesh;
    };
    const strict = new RepeatedBodies({ rounds: ['x', 'z'] }), plain = new RepeatedBodies();
    const first = part(1, [1, 0, 0], 0, POST), pair = close(2, 0); // apart at 0, one f32 coordinate at 9.7
    for (const bodies of [strict, plain]) {
      for (const mesh of [first, pair]) expect(bodies.place(mesh).body.mesh).toBe(mesh);
      expect(bodies.place(part(3, [9.7, 0, 4.4], 0, POST)).body.mesh).toBe(first);
      expect(bodies.place(close(4, 9.7)).body.mesh === pair).toBe(bodies === plain);
    }
  });

  it('rounds alike exactly as a vertex-by-vertex reading of both meshes does, against the first copy held and every later one', () => {
    // The body's own rounding is worked out once and kept: what it decides must be what reading both meshes each time decided.
    const reading = (first: MeshData, mesh: MeshData, k: number): boolean => {
      const at = ({ positions, origin }: MeshData, i: number) => Math.fround(positions[i * 3 + k] + (origin?.[k] ?? 0));
      const order = Array.from({ length: first.positions.length / 3 }, (_, i) => i).sort((p, q) => at(first, p) - at(first, q));
      for (let i = 1; i < order.length; i++) {
        const was = at(first, order[i]) - at(first, order[i - 1]), is = at(mesh, order[i]) - at(mesh, order[i - 1]);
        if (was === 0 ? is !== 0 : !(was > 2e-5 && is > 2e-5)) return false;
      }
      return true;
    };
    let seed = 7;
    const random = () => ((seed = Math.imul(seed, 48271) % 2147483647) & 0xffff) / 0x10000;
    // Two vertices a gap apart along x and along z: none, below a rounding, near `MIN_APART`, well apart.
    const gaps = [0, 3e-8, 1.9e-5, 2.05e-5, 2.4e-5, 1e-4];
    const shaped = (id: number, at: Point, gx: number, gz: number): MeshData => {
      const mesh = part(id, at, 0, POST);
      mesh.positions[3] = mesh.positions[0] + gx;
      mesh.positions[5] = mesh.positions[2] + gz;
      return mesh;
    };
    let taken = 0, refused = 0;
    for (const gx of gaps) {
      for (const gz of gaps) {
        const first = shaped(1, [random() * 4, 0, random() * 4], gx, gz);
        const strict = new RepeatedBodies({ rounds: ['x', 'z'] }), plain = new RepeatedBodies();
        strict.place(first);
        plain.place(first);
        for (let c = 0; c < 12; c++) {
          const far = c % 3 === 0 ? 4000 : 40;
          const copy = shaped(2 + c, [(random() - 0.5) * far, 0, (random() - 0.5) * far], gx, gz);
          const loose = plain.place(copy), held = strict.place(copy);
          if (loose.body.mesh !== first) continue; // not the same body moved at all
          const alike = reading(first, copy, 0) && reading(first, copy, 2);
          expect(held.body.mesh === first, `gaps ${gx}, ${gz}, copy ${c}`).toBe(alike);
          if (!alike) { refused++; continue; }
          taken++;
          for (const axis of ['x', 'y', 'z'] as const) expect(Object.is(held.offset[axis], loose.offset[axis])).toBe(true);
        }
      }
    }
    expect(taken).toBeGreaterThan(10);
    expect(refused).toBeGreaterThan(10);
  });

  it('leaves a mesh with coordinates too large for f32 to hold a body on its own', () => {
    const far = (id: number): MeshData => {
      const mesh = part(id, [0, 0, 0], 0, POST);
      return { ...mesh, origin: undefined, positions: mesh.positions.map((c, i) => (i % 3 === 0 ? c + 100000 : c)) };
    };
    const bodies = new RepeatedBodies();
    bodies.place(far(1));
    const second = far(2);
    expect(bodies.place(second).body.mesh).toBe(second);
  });
});
