/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The live plan cut of the Section bar and the floor-plan command (`collectStoreys`, `storeyCutElevation`) cuts a storey where its
 * sheet plan does: both read the project's levels the app makes when models load (`loadedModels`, then `syncProjectWithModels`),
 * so which storeys are one building's is one grouping, the levels' (`ProjectLevel.buildingKey`). The live list was read on its own:
 *
 * (a) Two buildings of one file, Casa (Parter 0, Mezanin 1.4, Etaj 2.8) and Garaj (Parter 1.4): the list kept one storey per
 * 0.5 m whatever its building, so Garaj's Parter, of the shorter name, put Casa's Mezanin out, and Casa's Parter was cut 1.2 m
 * up where its sheet plan cuts 0.9 m, under the Mezanin.
 * (b) Two files of one building each, apart on plan: House (storeys at 0 and 3) and the Annex (at 1.5 and 4.5). A file of one
 * building gave its storeys no building, so the Annex's floor at 1.5 was House's next and House's Ground was cut at 1.0 m; its
 * sheet plan cuts 1.2 m.
 * (c) Two buildings of one file, House B 1.5 m over House A (`staggered-buildings.ifc`): each ground floor cut at 1.2 m, as the
 * plan pane cuts it (`plan-cut-buildings.test.ts`).
 * (d) Two files of one building, footprints one: the architecture (Ground 0, First 3) and the structure, which states its slab
 * tops (EG -0.15, OG 2.85). Their storeys are one level standing at the finished floor; the live list kept the structure's EG, of
 * the shorter name, and cut the Ground at -0.15 + 1.2 = 1.05 where its sheet plan cuts 1.2.
 *
 * No geometry engine runs: the models are parsed and given the frame of meshes that were not moved, so a floor is its placement's
 * height, and a wall's mesh is a box the test states.
 */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { GeometryResult, MeshData } from '@ifc-lite/geometry';
import { IfcParser } from '@ifc-lite/parser';
import { useViewerStore, type FederatedModel } from '@/store';
import { fixtureModel, fixtureModels } from '@/test/store-fixture';
import { clearDraftHistory } from '@/drafting/draft-store';
import { loadedModels } from '@/project/project-sync';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { levelFloorY } from '@/project/view-defaults';
import type { PlanProjectView } from '@/project/types';
import { collectStoreys, storeyCutElevation } from './section-distance';

const FIXTURES = new URL('../../../../../packages/ifcsheet/src/__fixtures__/', import.meta.url);
const BOX = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } };
/** Closer than this two cuts are one: what float arithmetic leaves of 1.4 - 0.5. */
const SAME = 1e-9;

/** `name` from the fixtures with each `[from, to]` made, every `from` checked to be there. */
function fixture(name: string, changes: readonly (readonly [string, string])[]): string {
  let text = readFileSync(new URL(name, FIXTURES), 'utf8');
  for (const [from, to] of changes) {
    if (!text.includes(from)) throw new Error(`${name} no longer holds ${from}, which the test changes`);
    text = text.replace(from, to);
  }
  return text;
}

/**
 * (a) `staggered-buildings.ifc` as Casa and Garaj: Casa's Ground and First become Parter and Etaj (2.8 m), a Mezanin at 1.4 m is
 * added to it, and Garaj stands 1.4 m up with its Parter there and its Etaj at 4.4 m. Elevations stated as the floors stand.
 */
const casaGaraj = (): string => fixture('staggered-buildings.ifc', [
  ["'House A'", "'Casa'"],
  ["'House B'", "'Garaj'"],
  ["'Ground',$,$,#17,$,$,.ELEMENT.,0.);", "'Parter',$,$,#17,$,$,.ELEMENT.,0.);"],
  ['#19=IFCCARTESIANPOINT((0.,0.,3.));', '#19=IFCCARTESIANPOINT((0.,0.,2.8));'],
  ["'First',$,$,#21,$,$,.ELEMENT.,3.);", "'Etaj',$,$,#21,$,$,.ELEMENT.,2.8);"],
  ['#23=IFCCARTESIANPOINT((20.,0.,4.5));', '#23=IFCCARTESIANPOINT((20.,0.,1.4));'],
  ["'Ground',$,$,#29,$,$,.ELEMENT.,0.);", "'Parter',$,$,#29,$,$,.ELEMENT.,1.4);"],
  ["'First',$,$,#33,$,$,.ELEMENT.,3.);", "'Etaj',$,$,#33,$,$,.ELEMENT.,4.4);"],
  ['#35=IFCRELAGGREGATES', "#39=IFCCARTESIANPOINT((0.,0.,1.4));\n#40=IFCAXIS2PLACEMENT3D(#39,$,$);\n#41=IFCLOCALPLACEMENT(#13,#40);\n#42=IFCBUILDINGSTOREY('0aM9nQ4xS2tW7zX3lQ5rNo',$,'Mezanin',$,$,#41,$,$,.ELEMENT.,1.4);\n#35=IFCRELAGGREGATES"],
  ['#14,(#18,#22));', '#14,(#18,#42,#22));'],
]);
const CASA_PARTER = 18, CASA_MEZANIN = 42, CASA_ETAJ = 22, GARAJ_PARTER = 30;

/** (b) `one-building.ifc` as House, and as the Annex: 30 m east, 1.5 m up, its storeys stating 1.5 and 4.5, other GlobalIds. */
const house = (): string => fixture('one-building.ifc', []);
const annex = (): string => fixture('one-building.ifc', [
  ['#11=IFCCARTESIANPOINT((0.,0.,0.));', '#11=IFCCARTESIANPOINT((30.,0.,1.5));'],
  ["'Ground',$,$,#17,$,$,.ELEMENT.,0.);", "'Ground',$,$,#17,$,$,.ELEMENT.,1.5);"],
  ["'First',$,$,#21,$,$,.ELEMENT.,3.);", "'First',$,$,#21,$,$,.ELEMENT.,4.5);"],
  ["'House'", "'Annex'"],
]).replace(/\('0/g, "('3");
const GROUND = 18, FIRST = 22, GROUND_WALL = 23, FIRST_WALL = 24;

/** (c) `staggered-buildings.ifc` with House B 1.5 m over House A, its storeys stating 1.5 and 4.5. */
const staggered = (): string => fixture('staggered-buildings.ifc', [
  ['#23=IFCCARTESIANPOINT((20.,0.,4.5));', '#23=IFCCARTESIANPOINT((20.,0.,1.5));'],
  ["'Ground',$,$,#29,$,$,.ELEMENT.,0.);", "'Ground',$,$,#29,$,$,.ELEMENT.,1.5);"],
  ["'First',$,$,#33,$,$,.ELEMENT.,3.);", "'First',$,$,#33,$,$,.ELEMENT.,4.5);"],
]);
const A_GROUND = 18, B_GROUND = 30;

/** (d) `one-building.ifc` as the structure of House: 0.15 m lower, its storeys EG and OG stating -0.15 and 2.85, other GlobalIds. */
const structure = (): string => fixture('one-building.ifc', [
  ['#11=IFCCARTESIANPOINT((0.,0.,0.));', '#11=IFCCARTESIANPOINT((0.,0.,-0.15));'],
  ["'Ground',$,$,#17,$,$,.ELEMENT.,0.);", "'EG',$,$,#17,$,$,.ELEMENT.,-0.15);"],
  ["'First',$,$,#21,$,$,.ELEMENT.,3.);", "'OG',$,$,#21,$,$,.ELEMENT.,2.85);"],
  ["'House'", "'Tragwerk'"],
]).replace(/\('0/g, "('3");

/** A wall's mesh over the plan box `[x0, z0, x1, z1]` (x and z of the Y-up frame), 3 m high from `y`, by its id in the federation. */
function wall(id: number, [x0, z0, x1, z1]: readonly number[], y: number): MeshData {
  return { expressId: id, ifcType: 'IfcWall', positions: new Float32Array([x0, y, z0, x1, y + 3, z1]), normals: new Float32Array(6), indices: new Uint32Array(0), color: [0.8, 0.8, 0.8, 1] };
}

interface Loaded { id: string; text: string; meshes?: MeshData[]; idOffset?: number }

/** The models held as the viewer holds them, and the project's levels and plans the app makes of them when they load. */
async function load(...models: Loaded[]): Promise<void> {
  const held: FederatedModel[] = [];
  for (const { id, text, meshes = [], idOffset = 0 } of models) {
    const bytes = new Uint8Array(new TextEncoder().encode(text));
    const ds = await new IfcParser().parseColumnar(bytes.slice().buffer, { disableWorkerScan: true });
    const geometryResult = { meshes, totalTriangles: 0, totalVertices: 0, coordinateInfo: { originShift: { x: 0, y: 0, z: 0 }, originalBounds: BOX, shiftedBounds: BOX, hasLargeCoordinates: false } } as unknown as GeometryResult;
    held.push({ ...fixtureModel(id, { idOffset }), ifcDataStore: ds, geometryResult } as unknown as FederatedModel);
  }
  useViewerStore.setState({ ...fixtureModels(...held), geometryResult: held[0]?.geometryResult ?? null, mutationViews: new Map(), mutationVersion: 0 });
  resetProject();
  clearDraftHistory();
  const { refs, storeys } = loadedModels();
  syncProjectWithModels(refs, storeys);
}

/** The live list of storeys, read over the project's levels, as the Section bar and the floor-plan command read it. */
function liveStoreys() {
  return collectStoreys(useViewerStore.getState().models, null, useProjectStore.getState().levels);
}

/** Storey `expressId` of model `modelId`: its live cut and its sheet plan's, both as heights of the floor plus the cut. */
function cuts(modelId: string, expressId: number): { live: number; sheet: number } {
  const storeys = liveStoreys();
  const storey = storeys.find((s) => s.modelId === modelId && s.expressId === expressId);
  if (!storey) throw new Error(`storey #${expressId} of ${modelId} is not in the live list`);
  const globalId = useViewerStore.getState().models.get(modelId)?.ifcDataStore?.entities.getGlobalId(expressId);
  const { levels, views } = useProjectStore.getState();
  const level = levels.find((l) => !!globalId && l.storeyGlobalIds.includes(globalId));
  const plan = views.find((v): v is PlanProjectView => v.kind === 'plan' && !!globalId && v.level.storeyGlobalIds.includes(globalId));
  if (!level || !plan) throw new Error(`storey #${expressId} of ${modelId} has no level or no plan`);
  return { live: storeyCutElevation(storey, storeys), sheet: levelFloorY(level) + plan.cutHeight };
}

function agree(modelId: string, expressId: number, at: number): void {
  const { live, sheet } = cuts(modelId, expressId);
  assert.ok(Math.abs(live - sheet) < SAME, `storey #${expressId}: the live cut at ${live}, the sheet's at ${sheet}`);
  assert.ok(Math.abs(live - at) < SAME, `storey #${expressId} is cut at ${live}, not ${at}`);
}

describe('the live plan cut is the sheet plan\'s', () => {
  it('(a) two buildings of one file: Casa\'s Parter is cut under its Mezanin, which Garaj\'s Parter at its height does not put out', async () => {
    await load({ id: 'site', text: casaGaraj() });
    const listed = new Set(liveStoreys().map((s) => s.expressId));
    for (const id of [CASA_PARTER, CASA_MEZANIN, CASA_ETAJ, GARAJ_PARTER]) assert.ok(listed.has(id), `storey #${id} is in the live list`);
    // 1.4 m to the Mezanin: min(1.2, max(1.4 - 0.5, 1.4 / 2)) = 0.9.
    agree('site', CASA_PARTER, 0.9);
    agree('site', CASA_MEZANIN, 1.4 + 0.9);
    // Casa's top floor, and Garaj's Parter, 3 m under its Etaj: the default 1.2 m.
    agree('site', CASA_ETAJ, 2.8 + 1.2);
    agree('site', GARAJ_PARTER, 1.4 + 1.2);
  });

  it('(b) two files of one building each, apart on plan: House\'s floors are cut under House\'s next floor, not the Annex\'s', async () => {
    await load(
      { id: 'house', text: house(), meshes: [wall(GROUND_WALL, [0, -8, 10, 0], 0), wall(FIRST_WALL, [0, -8, 10, 0], 3)] },
      { id: 'annex', text: annex(), idOffset: 100, meshes: [wall(GROUND_WALL + 100, [30, -8, 40, 0], 1.5), wall(FIRST_WALL + 100, [30, -8, 40, 0], 4.5)] },
    );
    assert.equal(useProjectStore.getState().levels.length, 4, 'the two buildings keep their own levels');
    agree('house', GROUND, 1.2);
    agree('house', FIRST, 3 + 1.2);
    agree('annex', GROUND, 1.5 + 1.2);
  });

  it('(c) two buildings of one file on a slope: each ground floor is cut at 1.2 m, passing over the other\'s', async () => {
    await load({ id: 'slope', text: staggered() });
    agree('slope', A_GROUND, 1.2);
    agree('slope', B_GROUND, 1.5 + 1.2);
  });

  it('(d) two files of one building: the Ground is cut where its level stands, at the finished floor, not the structure\'s slab top', async () => {
    await load(
      { id: 'house', text: house(), meshes: [wall(GROUND_WALL, [0, -8, 10, 0], 0), wall(FIRST_WALL, [0, -8, 10, 0], 3)] },
      { id: 'structure', text: structure(), idOffset: 100, meshes: [wall(GROUND_WALL + 100, [0, -8, 10, 0], -0.15), wall(FIRST_WALL + 100, [0, -8, 10, 0], 2.85)] },
    );
    assert.equal(useProjectStore.getState().levels.length, 2, 'the two files\' storeys are one building\'s two levels');
    agree('house', GROUND, 1.2);
    agree('house', FIRST, 3 + 1.2);
  });
});
