/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A door that is a part of a curtain wall is drawn in the curtain wall, not on its own footprint. In the Hybrid BIM-office model
 * (01_BIMcollab_Example_ARC.ifc) the entrance is a double-acting double door in a glass wall whose body carries its open leaves, 3.3 m
 * across the wall. `hostWallMeshes` gave a curtain wall host no meshes, so the symbol was drawn on that footprint: its hinge 1.2 m off the
 * glass and its swing landing 2.5 m out of the building, on the concrete frame round it. Synthetic geometry stands in for the model (CI
 * has no `tests/models`): the stated invariant is that the leaf hinges on the curtain wall's face.
 */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { hostWallMeshes } from './opening-in-wall.js';
import { openingSymbols, symbolShapes } from './opening-symbols.js';
import { flattenShape } from './symbols.js';

const plane: SectionPlaneConfig = { axis: 'y', position: 1.2, flipped: false };

/** The corners of the box `x0..x1` by `y0..y1` (height) by `z0..z1`. */
function box(expressId: number, ifcType: string, [x0, x1]: [number, number], [y0, y1]: [number, number], [z0, z1]: [number, number]): MeshData {
  const positions: number[] = [];
  for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [y0, y1]) positions.push(x, y, z);
  return { expressId, ifcType, positions: new Float32Array(positions), indices: new Uint32Array(0), normals: new Float32Array(0), color: [1, 1, 1, 1] } as unknown as MeshData;
}

// A glass wall 0.15 m deep (z -0.075 to 0.075), a container with no body of its own (id 10): its parts are two mullions at the door's
// jambs, glass either side and a transom panel over the door. The door (id 20) is 3.33 m wide, 2.2 m high, and its body holds its two
// leaves drawn open both ways: 2.33 m across the wall.
const CURTAIN = 10, DOOR = 20;
const parts = [
  box(11, 'IfcMember', [0.9, 1], [0, 3], [-0.075, 0.075]),
  box(12, 'IfcMember', [4.33, 4.43], [0, 3], [-0.075, 0.075]),
  box(13, 'IfcPlate', [-2, 0.9], [0, 3], [-0.01, 0.01]),
  box(14, 'IfcPlate', [4.43, 7], [0, 3], [-0.01, 0.01]),
  box(15, 'IfcPlate', [1, 4.33], [2.2, 3], [-0.01, 0.01]),
];
const door = box(DOOR, 'IfcDoor', [1, 4.33], [0, 2.2], [-1.165, 1.165]);
const all = [...parts, door];
const hostOf = (id: number) => (id === DOOR ? CURTAIN : undefined);
const partsOf = (host: number) => (host === CURTAIN ? parts.map((p) => p.expressId) : []);

const symbolOf = (hostWalls: ReturnType<typeof hostWallMeshes>) => {
  const [symbol] = openingSymbols([door], plane, () => 0, () => null, () => null, () => false, hostWalls, (id) => id === DOOR);
  return symbolShapes(symbol).flatMap((s) => flattenShape(s).pts);
};

describe('a door that is a part of a curtain wall is drawn in it (Hybrid BIM-office entrance)', () => {
  it('hinges the leaves on the curtain wall face, not on the edge of the door\'s open-leaf body', () => {
    const pts = symbolOf(hostWallMeshes(all, hostOf, partsOf));
    // The glass wall's band is |y| <= 0.075 on the plan; the leaves start at one of its faces.
    const nearest = Math.min(...pts.map((p) => Math.abs(p.y)));
    expect(nearest).toBeLessThanOrEqual(0.075 + 1e-3);
    // Two leaves of half the 3.33 m opening reach no farther than one leaf's width past the wall face.
    const farthest = Math.max(...pts.map((p) => Math.abs(p.y)));
    expect(farthest).toBeLessThanOrEqual(0.075 + 3.33 / 2 + 0.1);
    // Between the mullions.
    expect(Math.min(...pts.map((p) => p.x))).toBeGreaterThanOrEqual(1 - 1e-3);
    expect(Math.max(...pts.map((p) => p.x))).toBeLessThanOrEqual(4.33 + 1e-3);
  });

  it('gives the curtain wall\'s parts as the host meshes', () => {
    expect(hostWallMeshes(all, hostOf, partsOf)(DOOR).map((m) => m.expressId)).toEqual([11, 12, 13, 14, 15]);
  });
});
