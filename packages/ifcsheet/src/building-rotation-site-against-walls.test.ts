/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { AXIS_OVERRULE_MIN_M2, buildingRotationOf, wallAxisRotation } from './building-axis.js';
import { squareTurn } from './plan-orientation.js';
import { generateDefaultSet } from './default-set.js';
import type { ElevationProjectView, PlanProjectView } from './document.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { trueNorthOf } from './true-north.js';
import { northDegrees } from './viewport-marks.js';

/** A wall as a box in the viewer frame (Y up): `len` along x, 3 m high, 0.2 m thick, its corner at (x, 0, z). */
function wallAlongX(expressId: number, x: number, z: number, len: number): MeshData {
  const [x0, x1, y0, y1, z0, z1] = [x, x + len, 0, 3, z, z + 0.2];
  const positions = new Float32Array([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]);
  const indices = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 3, 7, 6, 3, 6, 2, 0, 1, 5, 0, 5, 4]);
  return { expressId, ifcType: 'IfcWall', positions, normals: new Float32Array(positions.length), indices, color: [0.8, 0.8, 0.8, 1] };
}

const WALLS = [wallAlongX(1, 0, 0, 8), wallAlongX(2, 0, 5.8, 8)];
const THIRTY = Math.PI / 6;
const DEG = Math.PI / 180;

/** `mesh` turned `angle` radians about the vertical through the origin, counter-clockwise seen from above in IFC XY (the viewer's z is IFC -y). */
function turned(mesh: MeshData, angle: number): MeshData {
  const c = Math.cos(angle), s = Math.sin(angle);
  const p = mesh.positions;
  const positions = new Float32Array(p.length);
  for (let i = 0; i + 2 < p.length; i += 3) {
    positions[i] = p[i] * c + p[i + 2] * s;
    positions[i + 1] = p[i + 1];
    positions[i + 2] = -p[i] * s + p[i + 2] * c;
  }
  return { ...mesh, positions };
}

describe('the rotation a building is drawn square to, when its site says one thing and its walls another', () => {
  it('the walls of the fixture run along the world\'s axes', () => {
    expect(squareTurn(wallAxisRotation(WALLS))).toBe(0);
  });
  it('follows the walls: a building square to the world is not turned by its site\'s rotation', () => {
    // On main: 30 degrees, the site's.
    expect(squareTurn(buildingRotationOf(THIRTY, WALLS))).toBe(0);
  });
  it('walls turned 30 degrees with a site that states 30 agree: 30, the site\'s own value to its last digit', () => {
    const rotated = WALLS.map((w) => turned(w, THIRTY));
    expect(wallAxisRotation(rotated)!).toBeCloseTo(THIRTY, 4);
    // The usual case draws exactly as before the walls were read: the stated value, not the walls' float32 reading of it.
    expect(buildingRotationOf(THIRTY, rotated)).toBe(THIRTY);
    expect(squareTurn(buildingRotationOf(THIRTY, rotated))).toBeCloseTo(THIRTY, 12);
  });
  it('a site that states 30 degrees and no meshes yet: 30', () => {
    expect(buildingRotationOf(THIRTY, [])).toBe(THIRTY);
    expect(buildingRotationOf(THIRTY, null)).toBe(THIRTY);
    expect(buildingRotationOf(THIRTY, undefined)).toBe(THIRTY);
  });
  it('walls with no direction holding half of them and a site that states 30 degrees: 30', () => {
    // Five equal walls 18 degrees apart: each direction holds a fifth of the wall area.
    const scattered = [0, 18, 36, 54, 72].map((deg, i) => turned(wallAlongX(10 + i, 0, 0, 4), deg * DEG));
    expect(wallAxisRotation(scattered)).toBeNull();
    expect(buildingRotationOf(THIRTY, scattered)).toBe(THIRTY);
  });
  it('walls within half a degree of the site keep the site\'s value; walls a degree off are followed', () => {
    expect(buildingRotationOf(THIRTY, WALLS.map((w) => turned(w, THIRTY + 0.3 * DEG)))).toBe(THIRTY);
    expect(squareTurn(buildingRotationOf(THIRTY, WALLS.map((w) => turned(w, THIRTY + 1 * DEG))))).toBeCloseTo(THIRTY + 1 * DEG, 4);
  });
  it('a site turned 120 degrees (a quarter turn and 30) over walls square to the world: not turned', () => {
    expect(squareTurn(buildingRotationOf(THIRTY + Math.PI / 2, WALLS))).toBe(0);
  });
});

describe('thin wall evidence does not overrule a turned site', () => {
  /** The faces of a box wall `len` long, 3 m high, 0.2 m thick: both sides and both ends. */
  const faces = (len: number) => 2 * len * 3 + 2 * 0.2 * 3;
  // One askew wall of a few metres: a site turned 30 degrees whose facades are curtain walls (not counted) and whose one IfcWall stands at 10.
  const askew = [turned(wallAlongX(1, 0, 0, 4), 10 * DEG)];

  it('one 4 m wall at 10 degrees under a site turned 30: 30, the site\'s', () => {
    expect(faces(4)).toBeLessThan(AXIS_OVERRULE_MIN_M2);
    // The wall has a direction of its own, all of the walls' area on it; there is only too little of it.
    expect(wallAxisRotation(askew)! / DEG).toBeCloseTo(10, 3);
    expect(buildingRotationOf(THIRTY, askew)).toBe(THIRTY);
  });

  it('a site that states no rotation follows the one wall, as before', () => {
    expect(squareTurn(buildingRotationOf(undefined, askew)) / DEG).toBeCloseTo(10, 3);
    expect(squareTurn(buildingRotationOf(0, askew)) / DEG).toBeCloseTo(10, 3);
  });

  it('a room\'s worth of walls at 10 degrees overrules a site turned 30', () => {
    const room = [turned(wallAlongX(1, 0, 0, 6), 10 * DEG), turned(wallAlongX(2, 0, 4, 6), 10 * DEG)];
    expect(2 * faces(6)).toBeGreaterThanOrEqual(AXIS_OVERRULE_MIN_M2);
    expect(squareTurn(buildingRotationOf(THIRTY, room)) / DEG).toBeCloseTo(10, 3);
  });

  it('the fixture\'s walls, square to the world, hold enough to overrule its site: drawn square', () => {
    // WALLS: two 8 m walls; site-against-walls.ifc below: 4 x 2 m round, 72 m² of faces.
    expect(2 * faces(8)).toBeGreaterThanOrEqual(AXIS_OVERRULE_MIN_M2);
    expect(2 * faces(4) + 2 * faces(1.6)).toBeGreaterThanOrEqual(AXIS_OVERRULE_MIN_M2);
    expect(squareTurn(buildingRotationOf(THIRTY, WALLS))).toBe(0);
  });
});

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

/** How far `deg` is from the nearest multiple of `step`. */
const offStep = (deg: number, step: number) => Math.abs(deg - Math.round(deg / step) * step);

const FIXTURE = fileURLToPath(new URL('./__fixtures__/site-against-walls.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = existsSync(WASM) || process.env.CI ? null : 'wasm bundle not built: run `pnpm build:wasm:fetch`';
if (missing) console.warn(`[ifcsheet] skipping the site-against-walls test: ${missing}`);

/**
 * The file of the bug, through the CLI's own path (`openModel`, `generateDefaultSet`, `generateViewDrawings`): its IfcSite's placement
 * turns 30 degrees, its IfcBuilding's turns -30 relative to the site, so its walls stand square to the world. Before the walls were
 * preferred, its plan was drawn turned 30 degrees with every wall on the diagonal and its elevations looked at the building's corners.
 */
describe.skipIf(missing !== null)('a site turned 30 degrees over a building turned back -30, its walls square to the world (site-against-walls.ifc)', () => {
  let model: OpenedModel;
  let plan: PlanProjectView;
  let elevations: ElevationProjectView[];
  const drawings = new Map<string, Drawing2D>();

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FIXTURE)));
    const set = generateDefaultSet(model, { now: 0 });
    if (!set || !model.extent) throw new Error('no set: the model has no extent');
    plan = set.document.views.find((v): v is PlanProjectView => v.kind === 'plan' && !v.site)!;
    elevations = set.document.views.filter((v): v is ElevationProjectView => v.kind === 'elevation');
    for (const [id, d] of await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent)) drawings.set(id, d);
  }, 120_000);

  it('states the site\'s 30 degrees, and is not turned: its walls run along the world\'s axes', () => {
    expect(model.coordinateInfo?.buildingRotation).toBeCloseTo(THIRTY, 5);
    expect(model.extent?.square).toBeUndefined();
  });

  it('draws the default plan\'s walls square to the paper', () => {
    expect(plan.orientation).toBe('building');
    const angles = cutEdgeAngles(drawings.get(plan.id)!);
    expect(angles.length).toBeGreaterThanOrEqual(8);
    for (const a of angles) expect(offStep(a, 90)).toBeLessThan(1e-3);
  });

  it('points the plan\'s north arrow up the paper: no TrueNorth, so project north, not the site\'s rotation', () => {
    expect(northDegrees(drawings.get(plan.id)!.config.plane, trueNorthOf(model.dataStore))).toBeCloseTo(0, 9);
  });

  it('looks at the facades on the world\'s axes, not at the corners', () => {
    expect(elevations.map((e) => e.direction).sort()).toEqual(['east', 'north', 'south', 'west']);
    for (const e of elevations) expect(e.plane, e.direction).toBeUndefined();
  });
});
