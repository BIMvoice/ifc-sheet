/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a plan's symbols read from the meshes is read once and held (`mesh-plan-reads.ts`, `meshIndexOf`, `heightSpansOf`): the
 * same input gives the same object, and an input that changed is read again, so nothing held can answer for other geometry.
 */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { drawingProjector } from './drawing-frame.js';
import { meshYRange, planPoints } from './mesh-plan-reads.js';
import { hostedInCutWall } from './opening-hosts.js';
import { hostWallMeshes } from './opening-in-wall.js';
import { openingSymbols } from './opening-symbols.js';

const plane: SectionPlaneConfig = { axis: 'y', position: 1.2, flipped: false };

/** The corners of the box `x0..x1` by `y0..y1` (height) by `z0..z1`, plus `extraX` columns at both faces. */
function box(expressId: number, ifcType: string, [x0, x1]: [number, number], [z0, z1]: [number, number], [y0, y1]: [number, number], extraX: number[] = [], origin?: [number, number, number]): MeshData {
  const positions: number[] = [];
  for (const x of [x0, ...extraX, x1]) for (const z of [z0, z1]) for (const y of [y0, y1]) positions.push(x, y, z);
  return { expressId, ifcType, positions: new Float32Array(positions), indices: new Uint32Array(0), normals: new Float32Array(0), color: [1, 1, 1, 1], ...(origin ? { origin } : {}) } as unknown as MeshData;
}

describe('a mesh\'s height range (meshYRange)', () => {
  it('is the least and greatest y of its vertices, the same object when asked again', () => {
    const mesh = box(1, 'IfcWall', [0, 4], [-0.2, 0], [0.5, 3]);
    const range = meshYRange(mesh);
    expect([range.min, range.max]).toEqual([0.5, 3]);
    expect(meshYRange(mesh)).toBe(range);
  });

  it('is read again for a mesh given other positions, and is its own for another mesh of the same shape', () => {
    const mesh = box(1, 'IfcWall', [0, 4], [-0.2, 0], [0.5, 3]);
    const range = meshYRange(mesh);
    expect(meshYRange(box(1, 'IfcWall', [0, 4], [-0.2, 0], [0.5, 3]))).not.toBe(range);
    mesh.positions = box(1, 'IfcWall', [0, 4], [-0.2, 0], [1, 2]).positions;
    const moved = meshYRange(mesh);
    expect(moved).not.toBe(range);
    expect([moved.min, moved.max]).toEqual([1, 2]);
  });

  it('has no range for a mesh with no whole vertex', () => {
    const empty = { expressId: 1, positions: new Float32Array([1, 2]) } as unknown as MeshData;
    expect(meshYRange(empty)).toMatchObject({ min: Infinity, max: -Infinity });
  });
});

describe('a mesh\'s vertices on a plan (planPoints)', () => {
  it('are the projector\'s points in the positions\' order, the origin added, the same array when asked again', () => {
    const turned = { ...plane, turn: 0.4 } as SectionPlaneConfig;
    for (const p of [plane, { ...plane, flipped: true }, turned]) {
      const mesh = box(1, 'IfcWall', [0, 4], [-0.2, 0], [0, 3], [1.5], [100, 7, -40]);
      const pointsOf = planPoints(p), project = drawingProjector(p);
      const xy = pointsOf(mesh);
      const expected: number[] = [];
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const q = project(100 + mesh.positions[i], 7 + mesh.positions[i + 1], -40 + mesh.positions[i + 2]);
        expected.push(q.x, q.y);
      }
      expect([...xy]).toEqual(expected);
      expect(pointsOf(mesh)).toBe(xy);
    }
  });

  it('are read anew by another plan\'s reader', () => {
    const mesh = box(1, 'IfcWall', [1, 4], [-0.2, 0], [0, 3]);
    const here = planPoints(plane)(mesh), mirrored = planPoints({ ...plane, flipped: true })(mesh);
    expect(mirrored).not.toBe(here);
    expect(mirrored[0]).toBe(-here[0]);
    expect(mirrored[1]).toBe(here[1]);
  });
});

describe('the meshes of the wall a door stands in (hostWallMeshes)', () => {
  const wall = box(1, 'IfcWall', [0, 6], [-0.2, 0], [0, 3], [1.525, 2.425, 3.5, 4.4]);
  const doors = [box(2, 'IfcDoor', [1.5, 2.45], [-0.1, 0.015], [0, 2]), box(3, 'IfcDoor', [3.475, 4.425], [-0.1, 0.015], [0, 2])];
  const hostOf = (id: number) => (id === 2 || id === 3 ? 1 : undefined);

  it('are one list for every door of the wall', () => {
    const of = hostWallMeshes([wall, ...doors], hostOf);
    const first = of(2);
    expect(first).toEqual([wall]);
    expect(of(3)).toBe(first);
    expect(of(2)).toBe(first);
  });

  it('follow a mesh list that grew: a wall\'s second mesh added to the same list is among them', () => {
    const all = [wall, ...doors];
    expect(hostWallMeshes(all, hostOf)(2)).toEqual([wall]);
    const leaf = box(1, 'IfcWall', [0, 6], [-0.4, -0.2], [0, 3]);
    all.push(leaf);
    expect(hostWallMeshes(all, hostOf)(2)).toEqual([wall, leaf]);
  });

  it('find the walls round a door hosted in nothing on each plan asked for, the same on a plan asked for again', () => {
    const upper = box(4, 'IfcWall', [0, 6], [-0.2, 0], [3, 6], [1.525, 2.425]);
    const all = [wall, upper, ...doors];
    const of = hostWallMeshes(all, () => undefined);
    const read = { c: { x: 1.975, y: -0.05 }, u: { x: 1, y: 0 }, n: { x: 0, y: 1 }, width: 0.95, depth: 0.115 };
    expect(of(2, read, plane)).toEqual([wall]);
    expect(of(2, read, { ...plane, position: 4.2 })).toEqual([upper]);
    // Another reader over the same list, a plane with the same numbers: the walls as that plane cuts them, not another plane's.
    const again = hostWallMeshes(all, () => undefined);
    expect(again(2, read, { ...plane })).toEqual([wall]);
    expect(of(2, read, { ...plane, position: 4.2 })).toEqual([upper]);
  });
});

describe('whether a window above the cut is in a wall the plan cuts (hostedInCutWall)', () => {
  const high = box(2, 'IfcWindow', [1, 2], [-0.25, 0.05], [1.8, 2.4]);

  it('follows a mesh list that grew: the wall added to the same list is found', () => {
    const all = [high];
    const hostOf = (id: number) => (id === 2 ? 1 : undefined);
    expect(hostedInCutWall(all, hostOf, () => true)(2, 1.2)).toBe(false);
    all.push(box(1, 'IfcWall', [0, 4], [-0.2, 0], [0, 3]));
    expect(hostedInCutWall(all, hostOf, () => true)(2, 1.2)).toBe(true);
    // The same list asked again, by another plan: the same answer, and a cut above the wall misses it.
    expect(hostedInCutWall(all, hostOf, () => true)(2, 1.2)).toBe(true);
    expect(hostedInCutWall(all, hostOf, () => true)(2, 3.5)).toBe(false);
  });
});

describe('the symbols of a mesh list that grew', () => {
  it('include the door added to the same list', () => {
    const all = [box(2, 'IfcDoor', [1.5, 2.45], [-0.1, 0.015], [0, 2])];
    expect(openingSymbols(all, plane).map((s) => s.id)).toEqual([2]);
    all.push(box(3, 'IfcDoor', [3.475, 4.425], [-0.1, 0.015], [0, 2]));
    expect(openingSymbols(all, plane).map((s) => s.id)).toEqual([2, 3]);
  });
});
