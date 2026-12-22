/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The door and window symbols of an elevation of a building with many openings, and the doors it shows. An elevation asked twice
 * what lies in front (of its doors, then of its symbols and panes) and projected every corner of every mesh of the model each time:
 * about 0.5 s of the two elevations of a large model's set. The meshes are now measured in the view once a call (`mesh-view.ts`).
 *
 * The symbols and the doors here must be exactly the ones the code gave before: the same shapes, in the same order, to the last bit.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { DoorOperation } from './door-operation.js';
import { doorsShown } from './elevation-door-visible.js';
import { elevationOpeningSymbols } from './elevation-openings.js';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** The twelve triangles of a box whose corner `xi + 2 yi + 4 zi` is at the low or high end of each axis. */
const BOX = [0, 1, 3, 0, 3, 2, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 3, 7, 1, 7, 5];
type Span = [number, number];
interface More { alpha?: number; origin?: [number, number, number]; geometryClass?: number }

/** A box in the renderer frame (Y up), its face normals along world z; positions are given from `origin`. */
function box(expressId: number, ifcType: string, x: Span, y: Span, z: Span, more: More = {}): MeshData {
  const o = more.origin ?? [0, 0, 0];
  const positions: number[] = [];
  for (const zz of z) for (const yy of y) for (const xx of x) positions.push(xx - o[0], yy - o[1], zz - o[2]);
  return {
    expressId, ifcType, positions: new Float32Array(positions), normals: new Float32Array(24), indices: new Uint32Array(BOX), color: [0.8, 0.8, 0.8, more.alpha ?? 1], localToWorld: I,
    ...(more.origin ? { origin: more.origin } : {}), ...(more.geometryClass ? { geometryClass: more.geometryClass } : {}),
  } as unknown as MeshData;
}

const OPERATIONS: DoorOperation[] = [
  { motion: 'swing', hinge: 'left', towards: null, leaves: 1, doubleActing: false },
  { motion: 'swing', hinge: 'right', towards: null, leaves: 1, doubleActing: false },
  { motion: 'swing', hinge: null, towards: null, leaves: 2, doubleActing: false },
  { motion: 'sliding', hinge: null, towards: 'left', leaves: 1, doubleActing: false },
];

interface Facade { meshes: MeshData[]; doors: number[]; windows: number[] }

/**
 * A facade at z = 0 of `storeys` storeys 3 m high and `bays` bays 2 m wide. A bay has a window (a frame and one or two panes of
 * glass), a door, or neither, in a wall or in a gap of it; in front of it now and then a column, a balcony, a glass screen, a
 * wall, a space, an element the view hides. Behind the facade stand inner doors, and all round it `clutter` small boxes, most of
 * which reach no door or window: behind, in front, beside, above, some far from their mesh's origin, some of glass, some in front
 * of the view plane itself.
 */
function facade(storeys: number, bays: number, clutter: number, seed: number): Facade {
  const next = sequence(seed);
  const meshes: MeshData[] = [];
  const doors: number[] = [], windows: number[] = [];
  let id = 1;
  for (let s = 0; s < storeys; s++) {
    const base = s * 3;
    for (let b = 0; b < bays; b++) {
      const x = b * 2, what = next();
      const origin: [number, number, number] | undefined = next() < 0.3 ? [x + 1, base, -0.1] : undefined;
      if (next() < 0.92) meshes.push(box(id++, next() < 0.5 ? 'IfcWall' : 'IfcWallStandardCase', [x, x + 2], [base, base + 3], [-0.3, 0]));
      if (what < 0.45) {
        const w = id++;
        windows.push(w);
        meshes.push(box(w, 'IfcWindow', [x + 0.4, x + 1.6], [base + 0.9, base + 2.3], [-0.2, 0.03], { origin }));
        if (next() < 0.3) {
          meshes.push(box(w, 'IfcWindow', [x + 0.5, x + 0.98], [base + 1, base + 2.2], [-0.06, -0.05], { alpha: 0.3, origin }));
          meshes.push(box(w, 'IfcWindow', [x + 1.02, x + 1.5], [base + 1, base + 2.2], [-0.06, -0.05], { alpha: 0.3 }));
        } else meshes.push(box(w, 'IfcWindow', [x + 0.5, x + 1.5], [base + 1, base + 2.2], [-0.06, -0.05], { alpha: 0.3, origin }));
      } else if (what < 0.75) {
        const d = id++;
        doors.push(d);
        meshes.push(box(d, next() < 0.8 ? 'IfcDoor' : 'IfcDoorStandardCase', [x + 0.5, x + 1.5], [base, base + 2.1], [-0.15, 0.02], { origin }));
      }
      // What stands in front of the bay.
      if (next() < 0.2) { const at = x + 0.8 + next() * 0.6; meshes.push(box(id++, 'IfcColumn', [at, at + 0.3], [base, base + 3], [0.5, 0.8])); }
      if (next() < 0.15) { const at = base + 1 + next(); meshes.push(box(id++, 'IfcSlab', [x - 0.2, x + 2.2], [at, at + 0.2], [0, 1.2])); }
      if (next() < 0.1) meshes.push(box(id++, 'IfcPlate', [x, x + 2], [base, base + 3], [1, 1.01], { alpha: 0.3 }));
      if (next() < 0.1) meshes.push(box(id++, 'IfcWall', [x - 0.1, x + 1 + next()], [base, base + 3], [2, 2.2]));
      if (next() < 0.05) meshes.push(box(id++, 'IfcSpace', [x, x + 2], [base, base + 3], [0.5, 3]));
      if (next() < 0.05) meshes.push(box(id++, 'IfcWall', [x, x + 2], [base, base + 3], [0.5, 0.7], { geometryClass: 2 }));
      if (next() < 0.05) meshes.push(box(id++, 'IfcFurnishingElement', [x, x + 2], [base, base + 3], [0.4, 0.6]));
      if (next() < 0.05) meshes.push(box(id++, 'IfcWallType', [x, x + 2], [base, base + 3], [0.4, 0.6]));
      // An inner door behind every fourth bay: seen only through a gap of the wall, or not at all.
      if (b % 4 === 2) { const d = id++; doors.push(d); meshes.push(box(d, 'IfcDoor', [x + 0.5, x + 1.5], [base, base + 2.1], [-6.05, -6])); }
    }
  }
  const types = ['IfcFurnishingElement', 'IfcBeam', 'IfcMember', 'IfcSpace', 'IfcBuildingElementProxy', 'IfcSlab'];
  for (let c = 0; c < clutter; c++) {
    const x = -30 + next() * (bays * 2 + 60), y = -5 + next() * (storeys * 3 + 10), z = next() < 0.03 ? 55 : -25 + next() * 31;
    const w = 0.05 + next(), h = 0.05 + next(), d = 0.05 + next() * 0.5;
    const origin: [number, number, number] | undefined = next() < 0.3 ? [x, y, z] : undefined;
    meshes.push(box(id + (c % 900), types[Math.floor(next() * types.length)], [x, x + w], [y, y + h], [z, z + d], { origin, alpha: next() < 0.1 ? 0.4 : 1 }));
  }
  // A mesh with nothing in it hides nothing.
  meshes.push({ expressId: id + 1000, ifcType: 'IfcWall' } as unknown as MeshData);
  return { meshes, doors, windows };
}

const HIDDEN = new Set(['IFCFURNISHINGELEMENT']);
const FRONT = { axis: 'z', position: 50, flipped: false } as unknown as SectionPlaneConfig;
const BACK = { axis: 'z', position: -50, flipped: true } as unknown as SectionPlaneConfig;
const SIDE = { axis: 'x', position: 100, flipped: false } as unknown as SectionPlaneConfig;

describe('the door and window symbols of an elevation with many openings', () => {
  const f = facade(10, 24, 5000, 53);
  const visible = new Set([...f.doors, ...f.windows].filter((id) => id % 10 !== 0));
  const reads = { typedOf: () => null, operationOf: (id: number) => (id % 5 === 0 ? null : OPERATIONS[id % OPERATIONS.length]), flipsOf: (id: number) => id % 4 };
  const symbolsOf = (plane: SectionPlaneConfig, panes: boolean) => elevationOpeningSymbols(f.meshes, plane, visible, HIDDEN, reads, 'handle', { panes });
  /** Each door's world points, as `elevationOpeningSymbols` gathers them. */
  const doorWorld = () => {
    const out = new Map<number, number[]>();
    const isDoor = new Set(f.doors);
    for (const m of f.meshes) {
      if (!isDoor.has(m.expressId)) continue;
      const world = out.get(m.expressId) ?? [];
      const [ox, oy, oz] = m.origin ?? [0, 0, 0];
      for (let i = 0; i + 2 < m.positions.length; i += 3) world.push(ox + m.positions[i], oy + m.positions[i + 1], oz + m.positions[i + 2]);
      out.set(m.expressId, world);
    }
    return out;
  };

  it('are the same symbols, with their panes, from the front and from the back', () => {
    const front = symbolsOf(FRONT, true);
    // The facade is what it was built to be: windows with panes, doors with their opening lines, and some of each cut or left out.
    expect(front.filter((s) => s.kind === 'window').length).toBeGreaterThan(20);
    expect(front.filter((s) => s.kind === 'door').length).toBeGreaterThan(5);
    expect(front.some((s) => (s.panes?.length ?? 0) > 0)).toBe(true);
    expect(front.length).toBeLessThan(visible.size);
    // Taken with the code that projected every mesh for each of its two questions (before this change), on this facade.
    expect(hash(front)).toBe('f4d62d59ca67ec15');
    expect(hash(symbolsOf(BACK, true))).toBe('72b07dbbcb9e50f4');
    expect(hash(symbolsOf(FRONT, false))).toBe('f50866fe8096fc33');
    expect(hash(symbolsOf(SIDE, true))).toBe('90c08293e45d9459');
  });

  it('shows the same doors', () => {
    const doors = doorWorld();
    const shown = (m: MeshData) => m.expressId % 13 !== 0;
    const front = doorsShown(f.meshes, FRONT, doors, shown);
    expect(front.size).toBeGreaterThan(5);
    expect(front.size).toBeLessThan(doors.size);
    // Taken with the code before this change, on this facade: the ids in the order they are found.
    expect(hash([...front])).toBe('d43e8e63a2b88981');
    expect(hash([...doorsShown(f.meshes, BACK, doors, shown)])).toBe('fc5a8e74f8540659');
    expect(hash([...doorsShown(f.meshes, SIDE, doors, () => true)])).toBe('0b34f8c4587dd0d4');
  });
});
