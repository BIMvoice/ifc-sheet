/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A model's meshes measured once in an elevation's view (`mesh-view.ts`) and asked about twice (`occluders`): the numbers are the
 * ones the drawing's own projection gives, a second question with other boxes gets the answer a first one would, and nothing kept
 * from one mesh, one plane or one set of positions is read for another.
 */

import { describe, expect, it } from 'vitest';
import { signedDepth, type SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { worldToDrawing } from './drawing-frame.js';
import { elevationOpeningSymbols } from './elevation-openings.js';
import { MeshView } from './mesh-view.js';
import { occluders, STRIDE, type Box, type Occluders } from './pane-regions.js';
import { parseDoorOperation } from './door-operation.js';

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const BOX = [0, 1, 3, 0, 3, 2, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 3, 7, 1, 7, 5];
type Span = [number, number];

/** The positions of a box, corner `xi + 2 yi + 4 zi`, given from `origin`. */
function corners(x: Span, y: Span, z: Span, origin: readonly number[] = [0, 0, 0]): Float32Array {
  const out: number[] = [];
  for (const zz of z) for (const yy of y) for (const xx of x) out.push(xx - origin[0], yy - origin[1], zz - origin[2]);
  return new Float32Array(out);
}

function box(expressId: number, ifcType: string, x: Span, y: Span, z: Span, origin?: [number, number, number]): MeshData {
  return { expressId, ifcType, positions: corners(x, y, z, origin), normals: new Float32Array(24), indices: new Uint32Array(BOX), color: [1, 1, 1, 1], localToWorld: I, ...(origin ? { origin } : {}) } as unknown as MeshData;
}

/** Small boxes over and beside a 40 m by 30 m facade, at depths behind and in front of it; a third far from their mesh's origin. */
function scatter(count: number, seed: number): MeshData[] {
  const next = sequence(seed);
  return Array.from({ length: count }, (_, i) => {
    const x = -20 + next() * 80, y = -10 + next() * 50, z = -12 + next() * 16;
    return box(1 + (i % 300), 'IfcSlab', [x, x + 0.05 + next() * 2], [y, y + 0.05 + next() * 2], [z, z + 0.05 + next()], next() < 0.3 ? [x, y, z] : undefined);
  });
}

function boxes(count: number, seed: number): Box[] {
  const next = sequence(seed);
  return Array.from({ length: count }, () => {
    const x0 = next() * 40, y0 = next() * 30;
    return { x0, y0, x1: x0 + 0.2 + next() * 1.8, y1: y0 + 0.2 + next() * 1.8 };
  });
}

const kept = (occ: Occluders) => ({ count: occ.count, tri: Array.from(occ.tri.subarray(0, occ.count * STRIDE)), owner: Array.from(occ.owner.subarray(0, occ.count)) });
const FRONT = { axis: 'z', position: 50, flipped: false } as unknown as SectionPlaneConfig;
const all = () => true;

describe('the corners of a mesh as a view sees them', () => {
  const planes: Record<string, SectionPlaneConfig> = {
    front: FRONT,
    back: { axis: 'z', position: -3.5, flipped: true } as unknown as SectionPlaneConfig,
    side: { axis: 'x', position: 12.25, flipped: false } as unknown as SectionPlaneConfig,
    'other side': { axis: 'x', position: -7, flipped: true } as unknown as SectionPlaneConfig,
    plan: { axis: 'y', position: 1.2, flipped: false } as unknown as SectionPlaneConfig,
    'reflected plan': { axis: 'y', position: 2.4, flipped: false, reflected: true } as unknown as SectionPlaneConfig,
    'turned plan': { axis: 'y', position: 1.2, flipped: false, turn: 0.3 } as unknown as SectionPlaneConfig,
    oblique: {
      axis: 'z', position: 0, flipped: false,
      customPlane: { normal: { x: 0.6, y: 0, z: 0.8 }, distance: 4, origin: { x: 2.4, y: 1, z: 3.2 }, tangent: { x: 0.8, y: 0, z: -0.6 }, bitangent: { x: 0, y: 1, z: 0 } },
    } as unknown as SectionPlaneConfig,
  };

  for (const [name, plane] of Object.entries(planes)) {
    it(`are where the drawing's own projection puts them, and as deep: ${name}`, () => {
      const view = new MeshView(plane);
      for (const mesh of scatter(40, 7)) {
        const found = view.project(mesh);
        const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
        const xs: number[] = [], ys: number[] = [], depths: number[] = [];
        for (let i = 0; i < mesh.positions.length / 3; i++) {
          const w = { x: mesh.positions[i * 3] + ox, y: mesh.positions[i * 3 + 1] + oy, z: mesh.positions[i * 3 + 2] + oz };
          const p = worldToDrawing(plane, w);
          xs.push(p.x); ys.push(p.y); depths.push(-signedDepth(w, plane));
        }
        expect(found.count).toBe(8);
        expect(Array.from(view.px.subarray(0, 8))).toEqual(xs);
        expect(Array.from(view.py.subarray(0, 8))).toEqual(ys);
        expect(Array.from(view.pd.subarray(0, 8))).toEqual(depths);
        expect([found.x0, found.y0, found.x1, found.y1]).toEqual([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      }
    });
  }

  it('holds a mesh with more corners than any before it', () => {
    const view = new MeshView(FRONT);
    const many = { expressId: 1, ifcType: 'IfcSlab', positions: new Float32Array(Array.from({ length: 3 * 5000 }, (_, i) => i * 0.25)), indices: new Uint32Array(0) } as unknown as MeshData;
    expect(view.project(many).count).toBe(5000);
    expect(view.px[4999]).toBe(4999 * 3 * 0.25);
    expect(view.pd[4999]).toBe(50 - (4999 * 3 + 2) * 0.25);
  });
});

describe('what lies in front, asked twice of the same meshes', () => {
  const meshes = scatter(3000, 11);
  // Few boxes in one corner, then many all over: most meshes reach none of the first and some of the second, and the other way round.
  const first = boxes(30, 13).map((b) => ({ x0: b.x0 / 2, y0: b.y0 / 2, x1: b.x1 / 2, y1: b.y1 / 2 }));
  const second = boxes(200, 17);
  const odd = (m: MeshData) => m.expressId % 2 === 1;

  it('answers the second question as a first one would be answered', () => {
    const view = new MeshView(FRONT);
    const one = kept(occluders(meshes, FRONT, first, odd, true, view));
    const two = kept(occluders(meshes, FRONT, second, all, false, view));
    expect(one.count).toBeGreaterThan(0);
    expect(two.count).toBeGreaterThan(one.count);
    expect(one).toEqual(kept(occluders(meshes, FRONT, first, odd, true)));
    expect(two).toEqual(kept(occluders(meshes, FRONT, second, all)));
    // And the first again, after the second.
    expect(kept(occluders(meshes, FRONT, first, odd, true, view))).toEqual(one);
  });

  it('measures a mesh again when it has other positions', () => {
    const wall = box(1, 'IfcWall', [100, 101], [0, 1], [0, 0.2]);
    const window: Box = { x0: 0, y0: 0, x1: 1, y1: 1 };
    const view = new MeshView(FRONT);
    // Beside the window: nothing of it is kept.
    expect(occluders([wall], FRONT, [window], all, false, view).count).toBe(0);
    // Moved in front of the window, in the same mesh of the same array.
    (wall as { positions: Float32Array }).positions = corners([0, 1], [0, 1], [0, 0.2]);
    expect(kept(occluders([wall], FRONT, [window], all, false, view))).toEqual(kept(occluders([wall], FRONT, [window], all)));
    expect(occluders([wall], FRONT, [window], all, false, view).count).toBe(12);
    // And given another origin.
    (wall as { origin?: [number, number, number] }).origin = [100, 0, 0];
    expect(occluders([wall], FRONT, [window], all, false, view).count).toBe(0);
  });

  it('does not read a view of another plane', () => {
    const side = { axis: 'x', position: 100, flipped: false } as unknown as SectionPlaneConfig;
    const view = new MeshView(side);
    occluders(meshes, side, second, all, false, view);
    expect(kept(occluders(meshes, FRONT, second, all, false, view))).toEqual(kept(occluders(meshes, FRONT, second, all)));
  });

  it('keeps no triangle of an index that names no corner of its mesh', () => {
    const window: Box = { x0: 0, y0: 0, x1: 1, y1: 1 };
    // A box in front of the window, then a mesh of three corners whose second triangle names an eighth: the box's, were it read.
    const before = box(1, 'IfcColumn', [0, 1], [0, 1], [1, 2]);
    const broken = { expressId: 2, ifcType: 'IfcSlab', positions: new Float32Array([0, 0, 0.5, 1, 0, 0.5, 0, 1, 0.5]), indices: new Uint32Array([0, 1, 2, 0, 1, 7]), color: [1, 1, 1, 1] } as unknown as MeshData;
    const occ = occluders([before, broken], FRONT, [window], all);
    expect(Array.from(occ.owner.subarray(0, occ.count)).filter((id) => id === 2)).toHaveLength(1);
    expect(occ.count).toBe(13);
  });
});

describe('an elevation drawn twice from the same array of meshes', () => {
  const DOOR: [Span, Span, Span] = [[-0.45, 0.45], [0, 2.1], [-0.05, 0.05]];
  const reads = { typedOf: () => null, operationOf: () => parseDoorOperation('SINGLE_SWING_LEFT'), flipsOf: () => 0 };
  const symbols = (meshes: MeshData[], plane: SectionPlaneConfig) => elevationOpeningSymbols(meshes, plane, new Set(meshes.map((m) => m.expressId)), new Set(), reads);

  it('follows a wall moved in place, from behind the door to in front of it', () => {
    const meshes = [box(1, 'IfcDoor', ...DOOR), box(2, 'IfcWall', [-3, 3], [0, 3], [-1.2, -1])];
    expect(symbols(meshes, FRONT)).toHaveLength(1);
    // The same array, the same mesh, the same positions array: only its numbers change.
    meshes[1].positions.set(corners([-3, 3], [0, 3], [1, 1.2]));
    expect(symbols(meshes, FRONT)).toHaveLength(0);
    expect(symbols(meshes, FRONT)).toEqual(symbols([box(1, 'IfcDoor', ...DOOR), box(2, 'IfcWall', [-3, 3], [0, 3], [1, 1.2])], FRONT));
  });

  it('follows the plane: a wall in front from one side is behind from the other', () => {
    const meshes = [box(1, 'IfcDoor', ...DOOR), box(2, 'IfcWall', [-3, 3], [0, 3], [1, 1.2])];
    const back = { axis: 'z', position: -50, flipped: true } as unknown as SectionPlaneConfig;
    expect(symbols(meshes, FRONT)).toHaveLength(0);
    expect(symbols(meshes, back)).toHaveLength(1);
    expect(symbols(meshes, FRONT)).toHaveLength(0);
  });
});
