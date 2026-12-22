/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Two buildings on a slope (`__fixtures__/staggered-buildings.ifc`): House A at 0.0, House B 4.5 m higher, each with a Ground
 * (Elevation 0.0) and a First (Elevation 3.0). `IfcBuildingStorey.Elevation` is relative to its own building, so the four storeys
 * state two elevations at four heights. Levels were matched on the stated elevation alone (`levelsFromStoreys`), so the set had
 * two plans, not four: House B was missing from "Ground" and was cut 2.7 m above its floor on "First", over its doors and windows.
 *
 * Read the way the engine reads a model (`modelOfStores`: each storey's floor from its placement, its building from the spatial
 * tree), in the frame of meshes that were not moved, so a floor is its placement's height. No geometry engine runs: the set is
 * laid out over a stated extent.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { GeometryResult } from '@ifc-lite/geometry';
import { IfcParser } from '@ifc-lite/parser';
import { describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { PlanProjectView } from './document.js';
import { modelOfStores } from './model.js';
import { allPlans } from './set-template.js';
import { DEFAULT_PLAN_CUT_HEIGHT_M, levelFloorY, levelsFromStoreys, resolvePlanLevel, syncDefaultViews, type StoreyInput } from './view-defaults.js';

const FIXTURE = fileURLToPath(new URL('./__fixtures__/staggered-buildings.ifc', import.meta.url));
/** House B's placement, 20 m east of House A and 4.5 m above it. */
const B_ORIGIN = '#23=IFCCARTESIANPOINT((20.,0.,4.5));';
/** A storey's ObjectPlacement, the sixth attribute. */
const STOREY_PLACEMENT = /(IFCBUILDINGSTOREY\('[^']*',\$,'[^']*',\$,\$,)#\d+,/g;

const BOX = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } };
/** Meshes neither shifted nor re-based: a storey's floor is its placement's height. */
const FRAME: GeometryResult['coordinateInfo'] = { originShift: { x: 0, y: 0, z: 0 }, originalBounds: BOX, shiftedBounds: BOX, hasLargeCoordinates: false };
const EXTENT = { min: { x: -1, y: 0, z: -11 }, max: { x: 31, y: 10.5, z: 1 } };

function fixture(): string {
  const text = readFileSync(FIXTURE, 'utf8');
  if (!text.includes(B_ORIGIN)) throw new Error('the fixture no longer places House B where the tests move it from');
  return text;
}

/** House B on the same ground as House A. */
function sameHeight(): string {
  return fixture().replace(B_ORIGIN, '#23=IFCCARTESIANPOINT((20.,0.,0.));');
}

/** Every storey without a placement: no floor resolves, the stated elevation is all there is. */
function unplaced(): string {
  const text = fixture();
  if (text.match(STOREY_PLACEMENT)?.length !== 4) throw new Error('the fixture no longer has the four storey placements the test removes');
  return text.replace(STOREY_PLACEMENT, '$1$$,');
}

async function storeysOf(text: string): Promise<StoreyInput[]> {
  const bytes = new TextEncoder().encode(text);
  const ds = await new IfcParser().parseColumnar(bytes.buffer as ArrayBuffer, { disableWorkerScan: true });
  return modelOfStores(ds, [], FRAME).storeys;
}

function setOf(storeys: readonly StoreyInput[]): DefaultSet {
  const set = generateDefaultSet({ storeys, extent: EXTENT, proposalInput: () => null }, { now: 0 });
  if (!set) throw new Error('no set: the extent is stated');
  return set;
}

const plansOf = (set: DefaultSet): PlanProjectView[] => set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan');
const summary = (set: DefaultSet) => set.levels.map((l) => ({ name: l.name, floor: levelFloorY(l), storeys: l.storeyGlobalIds.length }));

describe('two buildings whose storeys state one elevation at different heights', () => {
  it('reads each storey with its floor and its building', async () => {
    const storeys = await storeysOf(fixture());
    const read = storeys.map((s) => [s.name, s.building, s.elevation, Math.round((s.floorY ?? Number.NaN) * 1000) / 1000]).sort((a, b) => String(a).localeCompare(String(b)));
    expect(read).toEqual([['First', 'House A', 3, 3], ['First', 'House B', 3, 7.5], ['Ground', 'House A', 0, 0], ['Ground', 'House B', 0, 4.5]]);
  });

  it('are four levels, one per floor, named with their buildings', async () => {
    const levels = levelsFromStoreys(await storeysOf(fixture()));
    // On main: two levels, 'First' and 'Ground', each merging both buildings' storeys at House A's floor.
    expect(levels.map((l) => ({ name: l.name, floor: Math.round(levelFloorY(l) * 1000) / 1000, storeys: l.storeyGlobalIds.length }))).toEqual([
      { name: 'First (House B)', floor: 7.5, storeys: 1 },
      { name: 'First (House A)', floor: 3, storeys: 1 },
      { name: 'Ground (House B)', floor: 4.5, storeys: 1 },
      { name: 'Ground (House A)', floor: 0, storeys: 1 },
    ]);
  });

  it('get a plan each, cut above its own floor', async () => {
    const set = setOf(await storeysOf(fixture()));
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
    const set = setOf(await storeysOf(fixture()));
    const views = set.document.views.filter((v) => !(v.kind === 'plan' && v.name === 'Ground (House B)'));
    // On main the plan of the other 'Ground' at the same stated elevation was taken for it, and none was added.
    const synced = syncDefaultViews(views, set.levels).filter((v) => v.kind === 'plan').map((v) => v.name);
    expect(synced.sort()).toEqual(['First (House A)', 'First (House B)', 'Ground (House A)', 'Ground (House B)']);
  });

  it('keep their names when the buildings are not named: the plans are told apart as any two views of one name', () => {
    const storeys: StoreyInput[] = [
      { name: 'Ground', elevation: 0, globalId: 'a0', floorY: 0 },
      { name: 'Ground', elevation: 0, globalId: 'b0', floorY: 4.5 },
    ];
    const set = setOf(storeys);
    expect(summary(set)).toEqual([{ name: 'Ground', floor: 4.5, storeys: 1 }, { name: 'Ground', floor: 0, storeys: 1 }]);
    expect(plansOf(set).map((p) => p.name)).toEqual(['Ground', 'Ground (2)']);
  });
});

describe('the architecture and structure models of one building', () => {
  /** One storey elevation stated by both; the structure model places its storeys at the top of the slab, 0.4 m under the finished floor. */
  const FEDERATED: StoreyInput[] = [
    { name: 'Level 0', elevation: 0, globalId: 'A0', floorY: 0, building: 'Architecture' },
    { name: 'Structure L0', elevation: 0, globalId: 'S0', floorY: -0.4, building: 'Structure' },
    { name: 'Level 1', elevation: 3, globalId: 'A1', floorY: 3, building: 'Architecture' },
    { name: 'Structure L1', elevation: 3, globalId: 'S1', floorY: 2.6, building: 'Structure' },
  ];

  it('are one level per stated elevation, their floors 0.4 m apart, with one plan each', () => {
    const set = setOf(FEDERATED);
    expect(summary(set)).toEqual([{ name: 'Level 1', floor: 3, storeys: 2 }, { name: 'Level 0', floor: 0, storeys: 2 }]);
    expect(plansOf(set).map((p) => p.name)).toEqual(['Level 1', 'Level 0']);
  });

  it('a slab apart is one level; a storey apart is two (floors 0.9 m and 1.1 m apart)', () => {
    const levelsApart = (metres: number) => levelsFromStoreys([
      { name: 'Ground', elevation: 0, globalId: 'a', floorY: 0, building: 'A' },
      { name: 'Ground', elevation: 0, globalId: 'b', floorY: metres, building: 'B' },
    ]).length;
    expect(levelsApart(0.9)).toBe(1);
    expect(levelsApart(1.1)).toBe(2);
  });
});

describe('what stays as it was', () => {
  it('two buildings on one ground: their storeys of one floor are one level, as before', async () => {
    const set = setOf(await storeysOf(sameHeight()));
    expect(summary(set)).toEqual([{ name: 'First', floor: 3, storeys: 2 }, { name: 'Ground', floor: 0, storeys: 2 }]);
    expect(plansOf(set).map((p) => p.name)).toEqual(['First', 'Ground']);
  });

  it('storeys with no placement: matched on their stated elevation alone, as before', async () => {
    const storeys = await storeysOf(unplaced());
    expect(storeys.every((s) => s.floorY === undefined)).toBe(true);
    const set = setOf(storeys);
    expect(summary(set)).toEqual([{ name: 'First', floor: 3, storeys: 2 }, { name: 'Ground', floor: 0, storeys: 2 }]);
    expect(plansOf(set).map((p) => [p.name, p.cutHeight])).toEqual([['First', DEFAULT_PLAN_CUT_HEIGHT_M], ['Ground', DEFAULT_PLAN_CUT_HEIGHT_M]]);
  });
});
