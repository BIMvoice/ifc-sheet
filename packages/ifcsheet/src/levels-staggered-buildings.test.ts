/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which storeys are one level: what the model says first. Storeys of one IfcBuilding are one building; so are the buildings of
 * two files whose footprints overlap on plan (the architecture and the structure model of one building). Within one building,
 * storeys are one level at one stated elevation and, when both floors resolve, floors within 1 m. Two buildings keep their own
 * levels however close their heights. Levels were matched on the stated elevation alone (`levelsFromStoreys`), and
 * `IfcBuildingStorey.Elevation` is relative to its own building, so two buildings on a slope were one level per stated elevation:
 * the set had two plans, not four, and House B was cut 2.7 m above its floor, over its doors and windows.
 *
 * Read the way the engine reads a model (`modelOfStores`: each storey's floor from its placement, its building and that building's
 * footprint from the spatial tree and the meshes), in the frame of meshes that were not moved, so a floor is its placement's
 * height. No geometry engine runs: a wall's mesh is a box the test states, and the set is laid out over a stated extent.
 *
 * (a) `__fixtures__/staggered-buildings.ifc`, one file with two IfcBuildings on a slope: House A at 0.0, House B 20 m east and
 * 4.5 m higher, each with a Ground (Elevation 0.0) and a First (Elevation 3.0). (b) the same with House B on House A's ground.
 * (c)-(e) `__fixtures__/one-building.ifc` read as two files.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { GeometryResult, MeshData } from '@ifc-lite/geometry';
import { IfcParser } from '@ifc-lite/parser';
import { describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { PlanProjectView } from './document.js';
import { modelOfStores } from './model.js';
import { allPlans } from './set-template.js';
import { DEFAULT_PLAN_CUT_HEIGHT_M, levelFloorY, levelsFromStoreys, resolvePlanLevel, syncDefaultViews, type StoreyBuilding, type StoreyInput } from './view-defaults.js';

const STAGGERED = fileURLToPath(new URL('./__fixtures__/staggered-buildings.ifc', import.meta.url));
const ONE_BUILDING = fileURLToPath(new URL('./__fixtures__/one-building.ifc', import.meta.url));
/** House B's placement, 20 m east of House A and 4.5 m above it. */
const B_ORIGIN = '#23=IFCCARTESIANPOINT((20.,0.,4.5));';
/** In `one-building.ifc`: the building's placement, and the First storey's within it. */
const HOUSE_ORIGIN = '#11=IFCCARTESIANPOINT((0.,0.,0.));';
const FIRST_ORIGIN = '#19=IFCCARTESIANPOINT((0.,0.,3.));';
/** In `one-building.ifc`: the walls of Ground and First. */
const GROUND_WALL = 23;
const FIRST_WALL = 24;
/** A storey's ObjectPlacement, the sixth attribute. */
const STOREY_PLACEMENT = /(IFCBUILDINGSTOREY\('[^']*',\$,'[^']*',\$,\$,)#\d+,/g;

const BOX = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } };
/** Meshes neither shifted nor re-based: a storey's floor is its placement's height. */
const FRAME: GeometryResult['coordinateInfo'] = { originShift: { x: 0, y: 0, z: 0 }, originalBounds: BOX, shiftedBounds: BOX, hasLargeCoordinates: false };
const EXTENT = { min: { x: -1, y: 0, z: -11 }, max: { x: 31, y: 10.5, z: 1 } };

function read(path: string, anchors: readonly string[]): string {
  const text = readFileSync(path, 'utf8');
  for (const anchor of anchors) if (!text.includes(anchor)) throw new Error(`${path} no longer holds ${anchor}, which the tests move`);
  return text;
}

const staggered = (): string => read(STAGGERED, [B_ORIGIN]);
/** (b) House B on the same ground as House A. */
const sameHeight = (): string => staggered().replace(B_ORIGIN, '#23=IFCCARTESIANPOINT((20.,0.,0.));');
const house = (): string => read(ONE_BUILDING, [HOUSE_ORIGIN, FIRST_ORIGIN, "'House'"]);

/**
 * The other model of the building, as the structure engineer exports it: other GlobalIds, the storeys at the top of the
 * structural slab, Ground 0.4 m and First 0.8 m under the architecture model's floors, at the same stated elevations.
 */
function structureModel(): string {
  return house().replace(HOUSE_ORIGIN, '#11=IFCCARTESIANPOINT((0.,0.,-0.4));').replace(FIRST_ORIGIN, '#19=IFCCARTESIANPOINT((0.,0.,2.6));').replace(/\('0/g, "('2").replace("'House'", "'Structure'");
}

/** A second building, the Annex, in a file of its own 30 m east of House: other GlobalIds, at House's heights. */
const annex = (): string => house().replace(HOUSE_ORIGIN, '#11=IFCCARTESIANPOINT((30.,0.,0.));').replace(/\('0/g, "('3").replace("'House'", "'Annex'");

/** Every storey without a placement: no floor resolves, the stated elevation is all there is. */
function unplaced(text: string, storeys: number): string {
  if (text.match(STOREY_PLACEMENT)?.length !== storeys) throw new Error(`the fixture no longer has the ${storeys} storey placements the test removes`);
  return text.replace(STOREY_PLACEMENT, '$1$$,');
}

/** A wall's mesh over the plan box `[x0, z0, x1, z1]` (x and z of the Y-up frame), 3 m high from `y`: its box is all a footprint reads. */
function wall(expressId: number, [x0, z0, x1, z1]: readonly number[], y: number): MeshData {
  return { expressId, ifcType: 'IfcWall', positions: new Float32Array([x0, y, z0, x1, y + 3, z1]), normals: new Float32Array(6), indices: new Uint32Array(0), color: [0.8, 0.8, 0.8, 1] };
}

/** The walls of `one-building.ifc` on the plan box `at`, floors at 0 and 3. */
const walls = (at: readonly number[]): MeshData[] => [wall(GROUND_WALL, at, 0), wall(FIRST_WALL, at, 3)];
/** House on plan, 10 by 8 m; the Annex 20 m east of it, where its file places it. */
const HOUSE_PLAN = [0, -8, 10, 0];
const ANNEX_PLAN = [30, -8, 40, 0];

async function storeysOf(text: string, meshes: MeshData[] = [], fileName?: string): Promise<StoreyInput[]> {
  const bytes = new TextEncoder().encode(text);
  const ds = await new IfcParser().parseColumnar(bytes.buffer as ArrayBuffer, { disableWorkerScan: true });
  return modelOfStores(ds, meshes, FRAME, fileName ? { fileName } : {}).storeys;
}

function setOf(storeys: readonly StoreyInput[]): DefaultSet {
  const set = generateDefaultSet({ storeys, extent: EXTENT, proposalInput: () => null }, { now: 0 });
  if (!set) throw new Error('no set: the extent is stated');
  return set;
}

const plansOf = (set: DefaultSet): PlanProjectView[] => set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan');
const round = (n: number): number => Math.round(n * 1000) / 1000;
const summary = (set: DefaultSet) => set.levels.map((l) => ({ name: l.name, floor: round(levelFloorY(l)), storeys: l.storeyGlobalIds.length }));
const byName = <T extends { name: string }>(rows: T[]): T[] => [...rows].sort((a, b) => a.name.localeCompare(b.name));

describe('(a) two IfcBuildings of one file on a slope, their storeys stating one elevation at different heights', () => {
  it('reads each storey with its floor and its building', async () => {
    const storeys = await storeysOf(staggered());
    const rows = storeys.map((s) => [s.name, s.building?.name, s.elevation, round(s.floorY ?? Number.NaN)]).sort((a, b) => String(a).localeCompare(String(b)));
    expect(rows).toEqual([['First', 'House A', 3, 3], ['First', 'House B', 3, 7.5], ['Ground', 'House A', 0, 0], ['Ground', 'House B', 0, 4.5]]);
    // One building per IfcBuilding: both storeys of a house share it, the two houses do not.
    const ids = new Set(storeys.map((s) => s.building?.id));
    expect(ids.size).toBe(2);
  });

  it('are four levels, one per floor, named with their buildings', async () => {
    const levels = levelsFromStoreys(await storeysOf(staggered()));
    // On main: two levels, 'First' and 'Ground', each merging both buildings' storeys at House A's floor.
    expect(levels.map((l) => ({ name: l.name, floor: round(levelFloorY(l)), storeys: l.storeyGlobalIds.length }))).toEqual([
      { name: 'First (House B)', floor: 7.5, storeys: 1 },
      { name: 'First (House A)', floor: 3, storeys: 1 },
      { name: 'Ground (House B)', floor: 4.5, storeys: 1 },
      { name: 'Ground (House A)', floor: 0, storeys: 1 },
    ]);
  });

  it('get a plan each, cut above its own floor', async () => {
    const set = setOf(await storeysOf(staggered()));
    const plans = plansOf(set);
    expect(plans.map((p) => p.name).sort()).toEqual(['First (House A)', 'First (House B)', 'Ground (House A)', 'Ground (House B)']);
    // Each plan is of its own level, and no two of one.
    const resolved = plans.map((p) => resolvePlanLevel(p, set.levels));
    expect(new Set(resolved).size).toBe(4);
    for (const [i, plan] of plans.entries()) {
      const level = resolved[i];
      expect(level?.name, plan.name).toBe(plan.name);
      const floor = levelFloorY(level!);
      const cut = floor + plan.cutHeight;
      expect(cut, `${plan.name} is cut above its floor`).toBeGreaterThan(floor);
      expect(cut, `${plan.name} is cut below its floor plus the plan cut`).toBeLessThanOrEqual(floor + DEFAULT_PLAN_CUT_HEIGHT_M + 1e-9);
    }
    // House B's ground floor is cut 1.2 m above its own floor (on main its storey was on 'Ground' at House A's floor, cut at 1.2).
    const bGround = plans.find((p) => p.name === 'Ground (House B)')!;
    expect(levelFloorY(resolvePlanLevel(bGround, set.levels)!) + bGround.cutHeight).toBeCloseTo(5.7, 6);
    // A set template lists a plan of every storey: all four.
    expect(allPlans(set.document.views)).toHaveLength(4);
  });

  it('gives one building\'s ground floor its plan back when only the other\'s is left', async () => {
    const set = setOf(await storeysOf(staggered()));
    const views = set.document.views.filter((v) => !(v.kind === 'plan' && v.name === 'Ground (House B)'));
    // On main the plan of the other 'Ground' at the same stated elevation was taken for it, and none was added.
    const synced = syncDefaultViews(views, set.levels).filter((v) => v.kind === 'plan').map((v) => v.name);
    expect(synced.sort()).toEqual(['First (House A)', 'First (House B)', 'Ground (House A)', 'Ground (House B)']);
  });

  it('keep their names when the buildings are not named: the plans are told apart as any two views of one name', () => {
    const storeys: StoreyInput[] = [
      { name: 'Ground', elevation: 0, globalId: 'a0', floorY: 0, building: { model: 'f', id: 1 } },
      { name: 'Ground', elevation: 0, globalId: 'b0', floorY: 4.5, building: { model: 'f', id: 2 } },
    ];
    const set = setOf(storeys);
    expect(summary(set)).toEqual([{ name: 'Ground', floor: 4.5, storeys: 1 }, { name: 'Ground', floor: 0, storeys: 1 }]);
    expect(plansOf(set).map((p) => p.name)).toEqual(['Ground', 'Ground (2)']);
  });
});

describe('(b) two IfcBuildings of one file at the same heights', () => {
  it('keep their own levels, each with its plan', async () => {
    const set = setOf(await storeysOf(sameHeight()));
    // On main, and by height alone: 'First' and 'Ground', two storeys each.
    expect(byName(summary(set))).toEqual([
      { name: 'First (House A)', floor: 3, storeys: 1 }, { name: 'First (House B)', floor: 3, storeys: 1 },
      { name: 'Ground (House A)', floor: 0, storeys: 1 }, { name: 'Ground (House B)', floor: 0, storeys: 1 },
    ]);
    expect(plansOf(set).map((p) => p.name).sort()).toEqual(['First (House A)', 'First (House B)', 'Ground (House A)', 'Ground (House B)']);
  });

  it('keep them when no floor resolves: which building comes first', async () => {
    const set = setOf(await storeysOf(unplaced(sameHeight(), 4)));
    expect(set.levels.map((l) => l.name).sort()).toEqual(['First (House A)', 'First (House B)', 'Ground (House A)', 'Ground (House B)']);
  });
});

describe('(c) the architecture and the structure model of one building, two files whose footprints overlap', () => {
  async function federated(): Promise<StoreyInput[]> {
    return [...await storeysOf(house(), walls(HOUSE_PLAN), 'architecture.ifc'), ...await storeysOf(structureModel(), walls(HOUSE_PLAN), 'structure.ifc')];
  }

  it('reads each file\'s building with its footprint, the plan box of its walls', async () => {
    const storeys = await federated();
    const buildings = new Map(storeys.map((s) => [`${s.building?.model} ${s.name}`, s.building]));
    expect(buildings.get('architecture.ifc Ground')?.footprint).toEqual({ min: { x: 0, z: -8 }, max: { x: 10, z: 0 } });
    expect(buildings.get('structure.ifc First')?.footprint).toEqual({ min: { x: 0, z: -8 }, max: { x: 10, z: 0 } });
    expect(storeys.map((s) => [s.building?.model, s.name, round(s.floorY ?? Number.NaN)]).sort((a, b) => String(a).localeCompare(String(b)))).toEqual([
      ['architecture.ifc', 'First', 3], ['architecture.ifc', 'Ground', 0], ['structure.ifc', 'First', 2.2], ['structure.ifc', 'Ground', -0.4],
    ]);
  });

  it('are one level per stated elevation, floors 0.4 m and 0.8 m apart, with one plan each', async () => {
    const set = setOf(await federated());
    expect(summary(set)).toEqual([{ name: 'First', floor: 3, storeys: 2 }, { name: 'Ground', floor: 0, storeys: 2 }]);
    expect(plansOf(set).map((p) => p.name)).toEqual(['First', 'Ground']);
  });

  it('within one building, 1 m is the limit: floors 0.9 m apart are one level, 1.1 m apart two', () => {
    const footprint = { min: { x: 0, z: -8 }, max: { x: 10, z: 0 } };
    const of = (model: string): StoreyBuilding => ({ model, id: 14, footprint });
    const levelsApart = (metres: number) => levelsFromStoreys([
      { name: 'Ground', elevation: 0, globalId: 'a', floorY: 0, building: of('architecture.ifc') },
      { name: 'Ground', elevation: 0, globalId: 's', floorY: -metres, building: of('structure.ifc') },
    ]).length;
    expect(levelsApart(0.9)).toBe(1);
    expect(levelsApart(1.1)).toBe(2);
  });
});

describe('(d) two buildings in two files whose footprints do not overlap, at the same heights', () => {
  it('keep their own levels, named with their buildings', async () => {
    const storeys = [...await storeysOf(house(), walls(HOUSE_PLAN), 'house.ifc'), ...await storeysOf(annex(), walls(ANNEX_PLAN), 'annex.ifc')];
    const set = setOf(storeys);
    // On main, and by height alone: 'First' and 'Ground', two storeys each.
    expect(byName(summary(set))).toEqual([
      { name: 'First (Annex)', floor: 3, storeys: 1 }, { name: 'First (House)', floor: 3, storeys: 1 },
      { name: 'Ground (Annex)', floor: 0, storeys: 1 }, { name: 'Ground (House)', floor: 0, storeys: 1 },
    ]);
    expect(plansOf(set).map((p) => p.name).sort()).toEqual(['First (Annex)', 'First (House)', 'Ground (Annex)', 'Ground (House)']);
  });
});

describe('(e) storeys without placement or meshes: as on main', () => {
  it('two files with no meshes and no placement: one level per stated elevation, cut 1.2 m above it', async () => {
    const storeys = [...await storeysOf(unplaced(house(), 2), [], 'house.ifc'), ...await storeysOf(unplaced(annex(), 2), [], 'annex.ifc')];
    expect(storeys.every((s) => s.floorY === undefined && s.building?.footprint === undefined)).toBe(true);
    const set = setOf(storeys);
    expect(summary(set)).toEqual([{ name: 'First', floor: 3, storeys: 2 }, { name: 'Ground', floor: 0, storeys: 2 }]);
    expect(plansOf(set).map((p) => [p.name, p.cutHeight])).toEqual([['First', DEFAULT_PLAN_CUT_HEIGHT_M], ['Ground', DEFAULT_PLAN_CUT_HEIGHT_M]]);
  });

  it('two files with no meshes, placed: one level per stated elevation while their floors are within 1 m', async () => {
    const storeys = [...await storeysOf(house(), [], 'architecture.ifc'), ...await storeysOf(structureModel(), [], 'structure.ifc')];
    expect(summary(setOf(storeys))).toEqual([{ name: 'First', floor: 3, storeys: 2 }, { name: 'Ground', floor: 0, storeys: 2 }]);
  });

  it('one building with no placement: its levels by stated elevation', async () => {
    const set = setOf(await storeysOf(unplaced(house(), 2)));
    expect(summary(set)).toEqual([{ name: 'First', floor: 3, storeys: 1 }, { name: 'Ground', floor: 0, storeys: 1 }]);
    expect(plansOf(set).map((p) => [p.name, p.cutHeight])).toEqual([['First', DEFAULT_PLAN_CUT_HEIGHT_M], ['Ground', DEFAULT_PLAN_CUT_HEIGHT_M]]);
  });
});
