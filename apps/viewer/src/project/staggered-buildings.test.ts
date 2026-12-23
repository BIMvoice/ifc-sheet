/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which storeys are one level, in the app: the level list the Wall reads (`loadedModels`, then `syncProjectWithModels`), from
 * models held as the viewer holds them, the same cases as the engine's (`packages/ifcsheet/src/levels-staggered-buildings.test.ts`).
 * Storeys of one IfcBuilding are one building, and so are two models' buildings whose footprints overlap; within one building
 * storeys are one level at one stated elevation and floors within 1 m; two buildings keep their own levels.
 *
 * (a) `packages/ifcsheet/src/__fixtures__/staggered-buildings.ifc`: two IfcBuildings on a slope, House A at 0.0, House B 4.5 m
 * higher, each with a Ground (Elevation 0.0) and a First (Elevation 3.0), which were two levels, matched on the stated elevation
 * alone. (b) the same with House B on House A's ground. (c)-(e) `one-building.ifc` loaded as two models. No geometry engine runs:
 * the models are parsed and given the frame of meshes that were not moved, so a floor is its placement's height, and a wall's
 * mesh is a box the test states.
 */

import '@/test/setup-dom.js';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { GeometryResult, MeshData } from '@ifc-lite/geometry';
import { IfcParser } from '@ifc-lite/parser';
import { useViewerStore, type FederatedModel } from '@/store';
import { fixtureModel, fixtureModels } from '@/test/store-fixture';
import { clearDraftHistory } from '@/drafting/draft-store';
import { ensureDrawingSet } from './drawing-set-actions';
import { modelLevels } from './model-levels';
import { loadedModels } from './project-sync';
import { removeProjectItem, resetProject, syncProjectWithModels, useProjectStore } from './project-store';
import { DEFAULT_PLAN_CUT_HEIGHT_M, levelFloorY, resolvePlanLevel } from './view-defaults';
import type { PlanProjectView } from './types';

const FIXTURES = new URL('../../../../packages/ifcsheet/src/__fixtures__/', import.meta.url);
/** House B's placement in `staggered-buildings.ifc`, 20 m east of House A and 4.5 m above it. */
const B_ORIGIN = '#23=IFCCARTESIANPOINT((20.,0.,4.5));';
/** In `one-building.ifc`: the building's placement, the First storey's within it, and the walls of Ground and First. */
const HOUSE_ORIGIN = '#11=IFCCARTESIANPOINT((0.,0.,0.));';
const FIRST_ORIGIN = '#19=IFCCARTESIANPOINT((0.,0.,3.));';
const GROUND_WALL = 23;
const FIRST_WALL = 24;
/** A storey's ObjectPlacement, the sixth attribute. */
const STOREY_PLACEMENT = /(IFCBUILDINGSTOREY\('[^']*',\$,'[^']*',\$,\$,)#\d+,/g;
const BOX = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } };
/** The two houses, 30 by 10 m on plan, 10.5 m from House A's floor to House B's top. */
const BOUNDS = { min: { x: -1, y: 0, z: -11 }, max: { x: 31, y: 10.5, z: 1 } };
const STAGGERED_NAMES = ['First (House A)', 'First (House B)', 'Ground (House A)', 'Ground (House B)'];

function fixture(name: string, anchors: readonly string[]): string {
  const text = readFileSync(new URL(name, FIXTURES), 'utf8');
  for (const anchor of anchors) if (!text.includes(anchor)) throw new Error(`${name} no longer holds ${anchor}, which the tests move`);
  return text;
}

const staggered = (): string => fixture('staggered-buildings.ifc', [B_ORIGIN]);
const sameHeight = (): string => staggered().replace(B_ORIGIN, '#23=IFCCARTESIANPOINT((20.,0.,0.));');
const house = (): string => fixture('one-building.ifc', [HOUSE_ORIGIN, FIRST_ORIGIN, "'House'"]);
/** The structure model of House: other GlobalIds, its storeys at the top of the slab, Ground 0.4 m and First 0.8 m under House's. */
const structureModel = (): string => house().replace(HOUSE_ORIGIN, '#11=IFCCARTESIANPOINT((0.,0.,-0.4));').replace(FIRST_ORIGIN, '#19=IFCCARTESIANPOINT((0.,0.,2.6));').replace(/\('0/g, "('2").replace("'House'", "'Structure'");
/** A second building, the Annex, in a model of its own 30 m east of House, at House's heights. */
const annex = (): string => house().replace(HOUSE_ORIGIN, '#11=IFCCARTESIANPOINT((30.,0.,0.));').replace(/\('0/g, "('3").replace("'House'", "'Annex'");

function unplaced(text: string, storeys: number): string {
  if (text.match(STOREY_PLACEMENT)?.length !== storeys) throw new Error(`the fixture no longer has the ${storeys} storey placements the test removes`);
  return text.replace(STOREY_PLACEMENT, '$1$$,');
}

/** A wall's mesh over the plan box `[x0, z0, x1, z1]` (x and z of the Y-up frame), 3 m high from `y`, by its id in the federation. */
function wall(id: number, [x0, z0, x1, z1]: readonly number[], y: number): MeshData {
  return { expressId: id, ifcType: 'IfcWall', positions: new Float32Array([x0, y, z0, x1, y + 3, z1]), normals: new Float32Array(6), indices: new Uint32Array(0), color: [0.8, 0.8, 0.8, 1] };
}

const HOUSE_PLAN = [0, -8, 10, 0];
const ANNEX_PLAN = [30, -8, 40, 0];

interface Loaded { id: string; text: string; plan?: readonly number[]; idOffset?: number; meshes?: MeshData[] }

/** The models held as the viewer holds them: parsed, each with its meshes under its id offset, in a frame that was not moved. */
async function load(...models: Loaded[]): Promise<void> {
  const held: FederatedModel[] = [];
  for (const { id, text, plan, idOffset = 0, meshes: given } of models) {
    const bytes = new TextEncoder().encode(text);
    const ds = await new IfcParser().parseColumnar(bytes.buffer as ArrayBuffer, { disableWorkerScan: true });
    const meshes = given ?? (plan ? [wall(GROUND_WALL + idOffset, plan, 0), wall(FIRST_WALL + idOffset, plan, 3)] : []);
    const geometryResult = { meshes, totalTriangles: 0, totalVertices: 0, coordinateInfo: { originShift: { x: 0, y: 0, z: 0 }, originalBounds: BOX, shiftedBounds: BOX, hasLargeCoordinates: false } } as unknown as GeometryResult;
    held.push({ ...fixtureModel(id, { idOffset }), ifcDataStore: ds, geometryResult } as unknown as FederatedModel);
  }
  useViewerStore.setState({ ...fixtureModels(...held), geometryResult: held[0]?.geometryResult ?? null, mutationViews: new Map(), mutationVersion: 0 });
  resetProject();
  clearDraftHistory();
  // What the app does when models load (`useProjectSync`): the levels of their storeys, a plan per level.
  const { refs, storeys } = loadedModels();
  syncProjectWithModels(refs, storeys);
}

const state = () => useProjectStore.getState();
const plans = () => state().views.filter((v): v is PlanProjectView => v.kind === 'plan');
const round = (n: number) => Math.round(n * 1000) / 1000;
const levelRows = () => state().levels.map((l) => [l.name, round(levelFloorY(l)), l.storeyGlobalIds.length] as const);
const byName = <T extends readonly [string, ...unknown[]]>(rows: T[]): T[] => [...rows].sort((a, b) => a[0].localeCompare(b[0]));

describe('(a) two IfcBuildings of one model on a slope, their storeys stating one elevation at different heights, in the app', () => {
  beforeEach(() => load({ id: 'm', text: staggered() }));

  it('reads each storey with its building', () => {
    assert.deepEqual(modelLevels('m').map((l) => `${l.name} ${l.building?.name}`).sort(), ['First House A', 'First House B', 'Ground House A', 'Ground House B']);
  });

  it('lists four levels, one per floor, named with their buildings', () => {
    // On main: 'First' and 'Ground', each holding both buildings' storeys at House A's floor.
    assert.deepEqual(levelRows(), [['First (House B)', 7.5, 1], ['First (House A)', 3, 1], ['Ground (House B)', 4.5, 1], ['Ground (House A)', 0, 1]]);
  });

  it('gives each level a plan of its own, cut above its own floor', () => {
    const levels = state().levels;
    assert.deepEqual(plans().map((p) => p.name).sort(), STAGGERED_NAMES);
    const resolved = plans().map((p) => resolvePlanLevel(p, levels));
    assert.equal(new Set(resolved).size, 4, 'no two plans are of one level');
    for (const [i, plan] of plans().entries()) {
      const level = resolved[i];
      assert.ok(level, `${plan.name} resolves`);
      assert.equal(level.name, plan.name);
      const floor = levelFloorY(level);
      const cut = floor + plan.cutHeight;
      assert.ok(cut > floor && cut <= floor + DEFAULT_PLAN_CUT_HEIGHT_M + 1e-9, `${plan.name}: cut at ${cut}, floor at ${floor}`);
    }
  });

  it('making the set whole draws a removed plan of one building\'s ground floor again, not taking the other\'s for it', () => {
    const removed = plans().find((p) => p.name === 'Ground (House B)');
    assert.ok(removed, 'House B has a ground floor plan');
    removeProjectItem(removed.id);
    ensureDrawingSet(null, BOUNDS);
    assert.deepEqual(plans().map((p) => p.name).sort(), STAGGERED_NAMES);
    const again = plans().find((p) => p.name === 'Ground (House B)');
    assert.ok(again);
    const level = resolvePlanLevel(again, state().levels);
    assert.ok(level);
    assert.equal(round(levelFloorY(level) + again.cutHeight), 5.7);
  });
});

describe('(b) two IfcBuildings of one model at the same heights, in the app', () => {
  it('keep their own levels, each with its plan', async () => {
    await load({ id: 'm', text: sameHeight() });
    // On main, and by height alone: 'First' and 'Ground', two storeys each.
    assert.deepEqual(byName(levelRows()), [['First (House A)', 3, 1], ['First (House B)', 3, 1], ['Ground (House A)', 0, 1], ['Ground (House B)', 0, 1]]);
    assert.deepEqual(plans().map((p) => p.name).sort(), STAGGERED_NAMES);
  });
});

describe('(c) the architecture and the structure model of one building, their footprints overlapping, in the app', () => {
  it('are one level per stated elevation, floors 0.4 m and 0.8 m apart, with one plan each', async () => {
    await load({ id: 'arch', text: house(), plan: HOUSE_PLAN }, { id: 'str', text: structureModel(), plan: HOUSE_PLAN, idOffset: 100 });
    // The footprint is read off each model's own meshes, under its id offset.
    assert.deepEqual(modelLevels('str', { footprints: true }).map((l) => l.building?.footprint), [
      { min: { x: 0, z: -8 }, max: { x: 10, z: 0 } }, { min: { x: 0, z: -8 }, max: { x: 10, z: 0 } },
    ]);
    assert.deepEqual(levelRows(), [['First', 3, 2], ['Ground', 0, 2]]);
    assert.deepEqual(plans().map((p) => p.name), ['First', 'Ground']);
  });
});

describe('(d) two buildings in two models whose footprints do not overlap, at the same heights, in the app', () => {
  it('keep their own levels, named with their buildings', async () => {
    await load({ id: 'house', text: house(), plan: HOUSE_PLAN }, { id: 'annex', text: annex(), plan: ANNEX_PLAN, idOffset: 100 });
    // On main, and by height alone: 'First' and 'Ground', two storeys each.
    assert.deepEqual(byName(levelRows()), [['First (Annex)', 3, 1], ['First (House)', 3, 1], ['Ground (Annex)', 0, 1], ['Ground (House)', 0, 1]]);
    assert.deepEqual(plans().map((p) => p.name).sort(), ['First (Annex)', 'First (House)', 'Ground (Annex)', 'Ground (House)']);
  });
});

describe('(e) storeys without placement or meshes, in the app: as on main', () => {
  it('two models with no meshes and no placement: one level per stated elevation, cut 1.2 m above it', async () => {
    await load({ id: 'house', text: unplaced(house(), 2) }, { id: 'annex', text: unplaced(annex(), 2), idOffset: 100 });
    assert.deepEqual(levelRows(), [['First', 3, 2], ['Ground', 0, 2]]);
    assert.deepEqual(plans().map((p) => [p.name, p.cutHeight]), [['First', DEFAULT_PLAN_CUT_HEIGHT_M], ['Ground', DEFAULT_PLAN_CUT_HEIGHT_M]]);
  });

  it('two models with no meshes, placed: one level per stated elevation while their floors are within 1 m', async () => {
    await load({ id: 'arch', text: house() }, { id: 'str', text: structureModel(), idOffset: 100 });
    assert.deepEqual(levelRows(), [['First', 3, 2], ['Ground', 0, 2]]);
  });
});

/** Walls on House A's and House B's ground floors (`#18`, `#30` of `staggered-buildings.ifc`), #39 and #40, for the meshes that give each house a footprint. */
function withGroundWalls(text: string): string {
  const end = text.lastIndexOf('ENDSEC;');
  const walls = [
    "#39=IFCWALL('0Wa1lLA2gR3oU4nD5wA6lL',$,'House A wall',$,$,$,$,$,$);",
    "#40=IFCWALL('1Wa1lLB2gR3oU4nD5wA6lL',$,'House B wall',$,$,$,$,$,$);",
    "#41=IFCRELCONTAINEDINSPATIALSTRUCTURE('2Co1nTA2gR3oU4nD5wA6lL',$,$,$,(#39),#18);",
    "#42=IFCRELCONTAINEDINSPATIALSTRUCTURE('2Co1nTB2gR3oU4nD5wA6lL',$,$,$,(#40),#30);",
  ].join('\n');
  return `${text.slice(0, end)}${walls}\n${text.slice(end)}`;
}

describe('(f) a structure model over both buildings of the architecture model, in the app', () => {
  // House A on [0, 10], House B on [20, 30]; the structure on [8, 28]: 16 m² of House A, 64 m² of House B.
  const architecture: Loaded = { id: 'arch', text: withGroundWalls(sameHeight()), meshes: [wall(39, [0, -8, 10, 0], 0), wall(40, [20, -8, 30, 0], 0)] };
  const structure: Loaded = { id: 'str', text: structureModel(), plan: [8, -8, 28, 0], idOffset: 100 };

  it('goes with the building it overlaps most, and the levels are the same whichever model loaded first', async () => {
    await load(architecture, structure);
    const first = state().levels;
    await load(structure, architecture);
    // Before: loaded first, the structure gave House A's levels its floors, 0.4 m and 0.8 m under the architecture's.
    assert.deepEqual(state().levels, first);
    assert.deepEqual(levelRows(), [['First (House A)', 3, 1], ['First (House B)', 3, 2], ['Ground (House A)', 0, 1], ['Ground (House B)', 0, 2]]);
    assert.ok(state().levels.find((l) => l.name === 'Ground (House B)')?.storeyGlobalIds.includes('2Gr1oU2nD3fL4oO5rS6tOr'), 'the structure\'s Ground is House B\'s');
  });
});
