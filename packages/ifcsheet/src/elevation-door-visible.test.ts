/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An elevation draws a door's opening lines only for a door on its facade (most of its face seen). Measured on a sample model: 132 door symbols on
 * the four elevations, 126 of them of doors of which the drawing keeps only a sliver (an inner door seen through a window, one behind a
 * wall); the six doors of the outer walls are the ones left.
 */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { elevationOpeningSymbols } from './elevation-openings.js';
import { doorsShown } from './elevation-door-visible.js';
import { parseDoorOperation } from './door-operation.js';

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** A box in the renderer frame (Y up), placed with the identity: face normals along world z. */
function box(expressId: number, ifcType: string, [x0, x1, y0, y1, z0, z1]: number[], alpha = 1): MeshData {
  const positions = new Float32Array([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  return { expressId, ifcType, positions, normals: new Float32Array(24), indices, color: [1, 1, 1, alpha], localToWorld: I } as unknown as MeshData;
}
const DOOR = [-0.45, 0.45, 0, 2.1, -0.05, 0.05];
const reads = { typedOf: () => null, operationOf: () => parseDoorOperation('SINGLE_SWING_LEFT'), flipsOf: () => 0 };
const plane = { axis: 'z', position: 50, flipped: false } as unknown as SectionPlaneConfig;
const doorSymbols = (meshes: MeshData[]) => elevationOpeningSymbols(meshes, plane, new Set(meshes.map((m) => m.expressId)), new Set(), reads).filter((s) => s.kind === 'door');
/** A wall 1 m past the door on one side or the other; one of the two sides is the viewer's. */
const wall = (z: number, id = 2, type = 'IfcWall') => box(id, type, [-3, 3, 0, 3, z, z + 0.2]);

describe('the doors an elevation draws opening lines for', () => {
  it('draws a door of the facade, with nothing in front of it', () => {
    // The viewer looks from +z: a wall at z -1.2 lies behind the door and leaves it whole.
    expect(doorSymbols([box(1, 'IfcDoor', DOOR), wall(-1.2)])).toHaveLength(1);
  });

  it('draws nothing for a door behind a wall (an inner door seen through the outer wall)', () => {
    expect(doorSymbols([box(1, 'IfcDoor', DOOR), wall(1)])).toHaveLength(0);
  });

  it('draws nothing for a door behind a window\'s glass', () => {
    const pane = (z: number) => box(3, 'IfcWindow', [-3, 3, 0, 3, z, z + 0.01], 0.3);
    expect(doorSymbols([box(1, 'IfcDoor', DOOR), pane(1)])).toHaveLength(0);
    expect(doorSymbols([box(1, 'IfcDoor', DOOR), pane(-1)])).toHaveLength(1);
  });

  it('keeps a door of the facade that a wall beside it does not cover', () => {
    const side = box(2, 'IfcWall', [1, 3, 0, 3, -1, 1]);
    expect(doorSymbols([box(1, 'IfcDoor', DOOR), side])).toHaveLength(1);
  });

  it('keeps a door with no usable geometry, and ignores a mesh without positions or indices', () => {
    const bare = { expressId: 9, ifcType: 'IfcWall' } as unknown as MeshData;
    expect(() => doorSymbols([box(1, 'IfcDoor', DOOR), bare])).not.toThrow();
    expect(doorsShown([bare], plane, new Map([[5, []], [6, [0, 0, 0]]]), () => true)).toEqual(new Set([5, 6]));
  });
});
