/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The door and window symbols of the plans of a building with many openings a wall. Each opening projected its whole host wall
 * onto the plan again (twice for a window: its rectangle and its fit), each plan read every vertex of the model for the heights
 * its walls span and grouped every mesh by element again: about 2.2 s of a large model's 28-sheet set. Each mesh and each host
 * wall is now read once (`mesh-plan-reads.ts`, `planReads`, `meshIndexOf`, `heightSpansOf`).
 *
 * The symbols here must be exactly the ones the code gave before: the same shapes, in the same order, to the last bit.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { DoorOperation } from './door-operation.js';
import { hostedInCutWall } from './opening-hosts.js';
import { hostWallMeshes } from './opening-in-wall.js';
import { openingSymbols } from './opening-symbols.js';

// Each number to the micrometre: `Math.sin` and `Math.cos` (a turned plan, a curved face) may differ in their last bit from one
// platform to another (V8 on Linux x86-64 and on macOS arm64), and a pin taken on one must hold on the other. A real change of a
// line or a symbol moves far more than a micrometre, or changes which lines there are.
const micro = (_key: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value, micro)).digest('hex').slice(0, 16);

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/**
 * A box from height `y0` to `y1`, `a0..a1` along the wall and `b0..b1` across it, with a column of corners at each of `extra`
 * along it (a wall's void jambs). `alongZ` turns it a quarter: the wall runs along z. Positions are given from `origin`.
 */
function box(expressId: number, ifcType: string, a: [number, number], b: [number, number], y: [number, number], extra: number[] = [], alongZ = false, origin: [number, number, number] = [0, 0, 0], localToWorld?: number[]): MeshData {
  const positions: number[] = [];
  for (const s of [a[0], ...extra, a[1]]) for (const t of b) for (const h of y) positions.push((alongZ ? t : s) - origin[0], h - origin[1], (alongZ ? s : t) - origin[2]);
  return { expressId, ifcType, positions: new Float32Array(positions), indices: new Uint32Array(0), normals: new Float32Array(0), color: [1, 1, 1, 1], ...(origin.some((v) => v !== 0) ? { origin } : {}), ...(localToWorld ? { localToWorld } : {}) } as unknown as MeshData;
}

interface Building {
  meshes: MeshData[];
  hostOf: (id: number) => number | undefined;
  partsOf: (host: number) => readonly number[];
  storeyOf: (id: number) => number | undefined;
  operationOf: (id: number) => DoorOperation | null;
}

const OPERATIONS: DoorOperation[] = [
  { motion: 'swing', hinge: 'left', towards: null, leaves: 1, doubleActing: false },
  { motion: 'swing', hinge: 'right', towards: null, leaves: 1, doubleActing: false },
  { motion: 'swing', hinge: null, towards: null, leaves: 2, doubleActing: false },
  { motion: 'sliding', hinge: null, towards: 'left', leaves: 1, doubleActing: false },
];

/**
 * `storeys` storeys 3 m apart, each with `walls` walls 30 m long, half of them along z, every wall with `openings` voids: a
 * door (hosted in the wall, or in nothing), a window the plan cuts, or a window above the cut. A wall is one mesh or two layers
 * of one element; some stand far from their mesh's origin. Each storey also has a curtain wall of mullions and panels with doors in it.
 */
function building(storeys: number, walls: number, openings: number, seed: number): Building {
  const next = sequence(seed);
  const meshes: MeshData[] = [];
  const hosts = new Map<number, number>(), parts = new Map<number, number[]>(), storey = new Map<number, number>(), operations = new Map<number, DoorOperation>();
  let id = 1;
  for (let level = 0; level < storeys; level++) {
    const base = level * 3;
    for (let w = 0; w < walls; w++) {
      const alongZ = w % 2 === 1, across = Math.floor(w / 2) * 6 + (alongZ ? 2.5 : 0), thick = [0.1, 0.2, 0.365][Math.floor(next() * 3)];
      const origin: [number, number, number] = next() < 0.3 ? [10, base, across] : [0, 0, 0];
      const wall = id++;
      const pitch = 30 / openings;
      const jambs: number[] = [], fillings: (() => void)[] = [];
      for (let o = 0; o < openings; o++) {
        const width = 0.7 + Math.floor(next() * 5) * 0.1, from = o * pitch + 0.3 + next() * (pitch - width - 0.6);
        jambs.push(from, from + width);
        const what = next(), filling = id++, lining = 0.025, proud = next() < 0.5 ? 0.015 : 0;
        storey.set(filling, level);
        fillings.push(() => {
          if (what < 0.5) {
            // A door: its frame wider than the void by its lining, thinner than the wall, standing in its outer half.
            const l2w = next() < 0.6 ? (alongZ ? [0, 0, -1, across, 0, 1, 0, base, 1, 0, 0, from, 0, 0, 0, 1] : [1, 0, 0, from, 0, 1, 0, base, 0, 0, 1, across, 0, 0, 0, 1]) : undefined;
            meshes.push(box(filling, 'IfcDoor', [from - lining, from + width + lining], [across - Math.min(thick, 0.115), across + proud], [base, base + 2.05], [], alongZ, origin, l2w));
            if (next() < 0.8) hosts.set(filling, wall);
            if (next() < 0.7) operations.set(filling, OPERATIONS[Math.floor(next() * OPERATIONS.length)]);
          } else {
            // A window the cut passes through (sill at 0.9 m), or one above it (sill at 1.8 m): its box reaching out past the wall's face.
            const sill = what < 0.85 ? 0.9 : 1.8;
            meshes.push(box(filling, 'IfcWindow', [from, from + width], [across - thick - 0.05, across + 0.05], [base + sill, base + sill + 0.6], [], alongZ, origin));
            hosts.set(filling, wall);
          }
        });
      }
      if (next() < 0.4) {
        // Two layers of one wall, each with the void's jambs.
        meshes.push(box(wall, 'IfcWall', [0, 30], [across - thick, across - thick / 2], [base, base + 3], jambs, alongZ, origin));
        meshes.push(box(wall, 'IfcWallStandardCase', [0, 30], [across - thick / 2, across], [base, base + 3], jambs, alongZ, origin));
      } else meshes.push(box(wall, 'IfcWall', [0, 30], [across - thick, across], [base, base + 3], jambs, alongZ, origin));
      for (const fill of fillings) fill();
    }
    // A curtain wall: no mesh of its own, 60 mullions and the panels between them, and a door every tenth bay.
    const curtain = id++, own: number[] = [];
    parts.set(curtain, own);
    for (let bay = 0; bay < 60; bay++) {
      const x = 40 + bay * 0.5, mullion = id++, panel = id++;
      own.push(mullion, panel);
      meshes.push(box(mullion, 'IfcMember', [x, x + 0.05], [-0.15, 0], [base, base + 3]));
      if (bay % 10 === 4) {
        const door = id++;
        storey.set(door, level);
        hosts.set(door, curtain);
        meshes.push(box(door, 'IfcDoor', [x + 0.05, x + 0.5], [-0.1, -0.05], [base, base + 2.1], [], false, [0, 0, 0], [1, 0, 0, x + 0.05, 0, 1, 0, base, 0, 0, 1, -0.1, 0, 0, 0, 1]));
        operations.set(door, OPERATIONS[bay % OPERATIONS.length]);
        own.pop();
      } else meshes.push(box(panel, 'IfcPlate', [x + 0.05, x + 0.5], [-0.09, -0.06], [base, base + 3]));
    }
  }
  return { meshes, hostOf: (i) => hosts.get(i), partsOf: (host) => parts.get(host) ?? [], storeyOf: (i) => storey.get(i), operationOf: (i) => operations.get(i) ?? null };
}

/** The symbols of the plan of `level` cut at `plane`, drawn from `shown` (the meshes the view shows) with the hosts read from `all`. */
function symbols(b: Building, all: readonly MeshData[], shown: readonly MeshData[], plane: SectionPlaneConfig, level: number) {
  return openingSymbols(
    shown, plane, (id) => id % 4, () => null, b.operationOf,
    hostedInCutWall(all, b.hostOf, (id) => b.storeyOf(id) === level, b.partsOf), hostWallMeshes(all, b.hostOf, b.partsOf),
    (id) => b.hostOf(id) !== undefined, () => ({ statesSize: false }),
  );
}

const planOf = (level: number, more: object = {}) => ({ axis: 'y', position: level * 3 + 1.2, flipped: false, ...more }) as SectionPlaneConfig;

describe('the door and window symbols of a building with many openings a wall', () => {
  const b = building(4, 16, 14, 23);

  it('are the same on every storey\'s plan, drawn from every mesh of the model as the app draws them', () => {
    // Taken with the code that projected a host wall for each of its openings (before this change), on this building.
    expect(hash([0, 1, 2, 3].map((level) => symbols(b, b.meshes, b.meshes, planOf(level), level)))).toBe('89a768151d84a967');
  });

  it('are the same drawn from the doors\' and windows\' meshes alone, as the engine\'s sheets draw them', () => {
    const joinery = b.meshes.filter((m) => m.ifcType === 'IfcDoor' || m.ifcType === 'IfcWindow');
    expect(hash([1, 3].map((level) => symbols(b, b.meshes, joinery, planOf(level), level)))).toBe('c93266ad8011344e');
  });

  it('are the same on a plan seen from below and on one turned to the building', () => {
    expect(hash(symbols(b, b.meshes, b.meshes, planOf(2, { flipped: true }), 2))).toBe('e7bd61a801e6cf64');
    expect(hash(symbols(b, b.meshes, b.meshes, planOf(1, { turn: 0.3 }), 1))).toBe('53f35a2ad46d75ed');
  });

  it('are the same for a view that hides elements: a new list of meshes each time, the same meshes', () => {
    const kept = () => b.meshes.filter((m) => m.expressId % 7 !== 0);
    const first = symbols(b, kept(), kept(), planOf(1), 1);
    expect(hash(first)).toBe('d63c45a59b17c9b0');
    expect(symbols(b, kept(), kept(), planOf(1), 1)).toEqual(first);
  });

  it('are the same when the same plan is drawn again', () => {
    const fresh = building(2, 8, 10, 5);
    const first = symbols(fresh, fresh.meshes, fresh.meshes, planOf(0), 0);
    expect(first.length).toBeGreaterThan(40);
    expect(symbols(fresh, fresh.meshes, fresh.meshes, planOf(0), 0)).toEqual(first);
    expect(hash(first)).toBe('440f3dde442f29f8');
  });
});
