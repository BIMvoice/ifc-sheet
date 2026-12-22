/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A building turned in its geometry, not its placement (the M1 review of a sample model: its walls run 31.5 degrees off
 * the world's axes while every placement is square, so its plans printed rotated on the paper and its elevations saw the
 * facades at an angle). On `__fixtures__/rotated-walls.ifc`, four walls round a 4 x 2 m box turned 30 degrees in the walls'
 * own placement, through the CLI's own path (`openModel`, `generateDefaultSet`, `generateViewDrawings`): the axis is read
 * from the walls, the plan draws them square to the paper with the north arrow turned by the rotation, every elevation
 * looks straight at a facade and is named for the compass point that facade faces, and the proposed sections cut square.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { buildingRotationOf, wallAxisRotation } from './building-axis.js';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { ElevationProjectView, PlanProjectView, SectionProjectView } from './document.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { northDegrees } from './viewport-marks.js';

const FIXTURE = fileURLToPath(new URL('./__fixtures__/rotated-walls.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = existsSync(WASM) || process.env.CI ? null : 'wasm bundle not built: run `pnpm build:wasm:fetch`';
if (missing) console.warn(`[ifcsheet] skipping the building axis test: ${missing}`);

const DEG = Math.PI / 180;
/** How far `deg` is from the nearest multiple of `step`. */
const offStep = (deg: number, step: number) => Math.abs(deg - Math.round(deg / step) * step);

/** A wall mesh of vertical quads, one per `[degrees, length]`, IFC XY directions in the viewer frame (z = -IFC y). */
function wallMesh(faces: readonly [number, number][]): MeshData {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [deg, len] of faces) {
    const dx = Math.cos(deg * DEG) * len, dz = -Math.sin(deg * DEG) * len;
    const i = positions.length / 3;
    positions.push(0, 0, 0, dx, 0, dz, dx, 3, dz, 0, 3, 0);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  return { expressId: 1, ifcType: 'IfcWall', positions: new Float32Array(positions), normals: new Float32Array(positions.length), indices: new Uint32Array(indices), color: [1, 1, 1, 1] };
}

/** The directions, degrees in [0, 180), of every cut edge longer than 5 cm. */
function cutEdgeAngles(d: Drawing2D): number[] {
  const out: number[] = [];
  for (const p of d.cutPolygons) {
    const r = p.polygon.outer;
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) return;
      out.push(((Math.atan2(b.y - a.y, b.x - a.x) / DEG) % 180 + 180) % 180);
    });
  }
  return out;
}

describe('wallAxisRotation', () => {
  it('folds the walls\' directions to a quarter turn, weighted by face area, and finds none in a model without a main one', () => {
    // A wall and the wall square to it say the same; 89.8 and 0.2 degrees are one direction across the fold.
    expect(wallAxisRotation([wallMesh([[30, 10], [120, 6], [210, 10]])])! / DEG).toBeCloseTo(30, 4);
    const across = wallAxisRotation([wallMesh([[89.8, 5], [0.2, 5]])])! / DEG;
    expect(Math.min(across, 90 - across)).toBeLessThan(0.01);
    // A short wall at 10 degrees does not outweigh the long ones at 58.5 (the sample model's).
    expect(wallAxisRotation([wallMesh([[58.5, 20], [148.5, 12], [10, 2]])])! / DEG).toBeCloseTo(58.5, 4);
    // Walls every way: no direction holds half of them.
    expect(wallAxisRotation([wallMesh([[0, 4], [20, 4], [40, 4], [60, 4], [75, 4]])])).toBeNull();
    expect(wallAxisRotation([])).toBeNull();
  });

  it('reads the same rotation, to its last digit, whatever order the wall meshes come in', () => {
    // Walls of uneven sizes a few tenths of a degree apart, as a model's are: their areas add up to other last digits in another
    // order (of these six meshes' 720 orders, 276 gave a rotation one digit off the other 444's, before the walls were put in order).
    const faces: [number, number][][] = [[[30.2, 4.1], [120.1, 2.3]], [[29.9, 7.7]], [[30.4, 1.3], [210.3, 5.9]], [[119.8, 3.7]], [[30.05, 6.1], [299.7, 0.9]], [[30.15, 2.9]]];
    const orders = <T,>(items: T[]): T[][] => (items.length < 2 ? [items] : items.flatMap((item, i) => orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest])));
    // Each wall its own element, then all of them one element's meshes (told apart by their geometry alone).
    for (const idOf of [(i: number) => 10 + i, () => 7]) {
      const walls = faces.map((f, i) => ({ ...wallMesh(f), expressId: idOf(i) }));
      const read = new Set(orders(walls).map((order) => wallAxisRotation(order)));
      expect(read.size).toBe(1);
      expect([...read][0]! / DEG).toBeCloseTo(30.1, 0);
    }
  });

  it('the walls win over a site rotation they do not run along; a square or absent one falls to the walls', () => {
    const walls = [wallMesh([[30, 10], [120, 6]])];
    // A site turned 48 degrees whose walls run at 30: drawn square to the walls, not with every wall 18 degrees off the sheet's axes.
    expect(buildingRotationOf(48 * DEG, walls)! / DEG).toBeCloseTo(30, 4);
    expect(buildingRotationOf(0, walls)! / DEG).toBeCloseTo(30, 4);
    expect(buildingRotationOf(undefined, walls)! / DEG).toBeCloseTo(30, 4);
    expect(buildingRotationOf(undefined, [])).toBeUndefined();
  });
});

describe.skipIf(missing !== null)('a building its walls turn 30 degrees, its placements square (rotated-walls.ifc)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let plan: PlanProjectView;
  let elevations: ElevationProjectView[];
  const drawings = new Map<string, Drawing2D>();
  const turnDeg = () => model.extent!.square!.turn / DEG;

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FIXTURE)));
    const made = generateDefaultSet(model, { now: 0 });
    if (!made || !model.extent) throw new Error('no set: the model has no extent');
    set = made;
    plan = set.document.views.find((v): v is PlanProjectView => v.kind === 'plan' && !v.site)!;
    elevations = set.document.views.filter((v): v is ElevationProjectView => v.kind === 'elevation');
    for (const [id, d] of await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent)) drawings.set(id, d);
  }, 120_000);

  it('states no site rotation and reads the 30 degrees from its walls', () => {
    expect(model.coordinateInfo?.buildingRotation ?? 0).toBeCloseTo(0, 9);
    expect(turnDeg()).toBeCloseTo(30, 3);
  });

  it('draws the default plan\'s walls square to the paper, within half a degree', () => {
    const angles = cutEdgeAngles(drawings.get(plan.id)!);
    expect(angles.length).toBeGreaterThanOrEqual(8);
    for (const a of angles) expect(offStep(a, 90)).toBeLessThan(0.5);
  });

  it('turns the plan\'s north arrow by the rotation, to real north', () => {
    expect(northDegrees(drawings.get(plan.id)!.config.plane, null)).toBeCloseTo(-turnDeg(), 3);
  });

  it('looks at each facade square on, from the compass point it faces', () => {
    expect(elevations.map((e) => e.direction).sort()).toEqual(['east', 'north', 'south', 'west']);
    // The facades' outward normals in the viewer frame (x east, z south): the box's sides turned 30 degrees.
    const wall = { x: Math.cos(30 * DEG), z: -Math.sin(30 * DEG) };
    const compass = { north: { x: 0, z: -1 }, south: { x: 0, z: 1 }, east: { x: 1, z: 0 }, west: { x: -1, z: 0 } } as const;
    for (const e of elevations) {
      const n = e.plane?.custom?.normal;
      if (!n) throw new Error(`the ${e.direction} elevation has no plane square to the building`);
      // Perpendicular to a main facade: along a wall's direction or square to it, within half a degree.
      const along = Math.abs(n[0] * wall.x + n[2] * wall.z);
      expect(Math.min(along, Math.sqrt(Math.max(0, 1 - along * along))), e.direction).toBeLessThan(Math.sin(0.5 * DEG));
      expect(n[1]).toBe(0);
      // Named for the nearest compass point the facade faces.
      const c = compass[e.direction];
      expect(n[0] * c.x + n[2] * c.z, e.direction).toBeGreaterThan(Math.cos(45 * DEG));
    }
  });

  it('draws each facade at its true length, not foreshortened', () => {
    for (const e of elevations) {
      const d = drawings.get(e.id)!;
      const xs = [...d.lines.filter((l) => l.ifcType === 'IfcWall').flatMap((l) => [l.line.start.x, l.line.end.x]), ...d.projectionPolygons.filter((p) => p.ifcType === 'IfcWall').flatMap((p) => p.polygon.outer.map((q) => q.x))];
      const width = Math.max(...xs) - Math.min(...xs);
      expect(width, e.direction).toBeCloseTo(e.direction === 'north' || e.direction === 'south' ? 4 : 2, 2);
    }
  });

  it('cuts the proposed sections square to the walls', () => {
    const sections = set.document.views.filter((v): v is SectionProjectView => v.kind === 'section');
    expect(sections.length).toBeGreaterThan(0);
    for (const s of sections) {
      const n = s.plane.custom!.normal;
      const deg = Math.atan2(-n[2], n[0]) / DEG;
      expect(offStep(deg - 30, 90), s.name).toBeLessThan(0.5);
    }
  });
});
