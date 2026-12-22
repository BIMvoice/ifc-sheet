/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1031, the app's half: the set the Wall lays out when a model opens gives the lowest plan the depth the engine's
 * set gives it, down to the footings under the ground floor. The fixture is the engine's
 * (`packages/ifcsheet/src/__fixtures__/footings-under-ground-floor.ifc`: a strip and a pad footing from -0.8 to -0.2 m
 * under a ground floor at 0, a first floor at 3.0 m); `foundation-plan.test.ts` there draws the plan. A second fixture
 * (`footings-and-a-far-one.ifc`) adds a stray footing 60 m below the building, which the framing leaves out of the set's
 * extent and which decides no depth.
 *
 * The foundation plan in the starting set: the footings give the Wall's new set, as the engine's, a foundation plan on the
 * lowest level, alone on a sheet after the plans' sheets; a saved set reopened on the model gains none and keeps its sheets.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateDefaultSet, type DefaultSet } from '@bimvoice/ifcsheet';
import { openModel } from '@bimvoice/ifcsheet/headless';
import { loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { setExtent } from '@/draft-set/body';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { useViewerStore } from '@/store';
import { ensureDrawingSet, startDrawingSet } from './drawing-set-actions';
import { buildingFraming } from './model-rooms';
import { modelLevels } from './model-levels';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION, parseProjectFile } from './project-file';
import { addProjectView, loadProjectDocument, resetProject, syncProjectWithModels, useProjectStore } from './project-store';
import type { MeshData } from '@ifc-lite/geometry';
import type { AxisBounds } from '@/lib/section/section-distance';
import type { ProjectSheet, ProjectView } from './types';

const FIXTURE = fileURLToPath(new URL('../../../../packages/ifcsheet/src/__fixtures__/footings-under-ground-floor.ifc', import.meta.url));

type Plan = Extract<ProjectView, { kind: 'plan' }>;
const planOf = (views: readonly ProjectView[], name: string): Plan => {
  const found = views.find((v): v is Plan => v.kind === 'plan' && v.name === name);
  assert.ok(found, `the set has a plan ${name}`);
  return found;
};

const FAR = fileURLToPath(new URL('../../../../packages/ifcsheet/src/__fixtures__/footings-and-a-far-one.ifc', import.meta.url));

/** What the app does when `file` opens on an empty project, then what the Wall does once the geometry is in. */
async function openOnTheWall(file: string): Promise<{ meshes: MeshData[]; extent: AxisBounds }> {
  await loadPlanModel(file);
  resetProject();
  syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
  const { models, geometryResult } = useViewerStore.getState();
  const meshes = [...models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
  const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
  assert.ok(extent, 'the app measures the building');
  assert.ok(startDrawingSet(meshes, extent), 'the Wall lays out a set');
  return { meshes, extent };
}

async function engineSet(file: string): Promise<DefaultSet> {
  const made = generateDefaultSet(await openModel(new Uint8Array(readFileSync(file))));
  assert.ok(made, 'the engine lays out a set');
  return made;
}

describe('the Wall\'s set sees the footings under the ground floor, as the engine\'s does (#1031)', { skip: planModelMissing(FIXTURE) }, () => {
  let app: ProjectView[];
  let engine: DefaultSet;
  let opened: { meshes: MeshData[]; extent: AxisBounds };

  before(async () => {
    opened = await openOnTheWall(FIXTURE);
    app = useProjectStore.getState().views;
    engine = await engineSet(FIXTURE);
  });

  it('the ground plan sees a centimetre past the footings\' underside, 0.8 m below its floor', () => {
    assert.equal(planOf(app, 'Ground floor').cutHeight, 1.2);
    assert.equal(planOf(app, 'Ground floor').viewDepth, 2.01);
  });

  it('the first-floor plan keeps the default depth', () => {
    assert.equal(planOf(app, 'First floor').viewDepth, undefined);
  });

  it('the engine gives the same plans the same depths', () => {
    for (const name of ['Ground floor', 'First floor']) {
      assert.equal(planOf(engine.document.views, name).viewDepth, planOf(app, name).viewDepth, `${name} depth`);
    }
  });

  it('makes the engine\'s foundation plan in the starting set: on the lowest level, alone on the sheet after the plans\' sheet, set up alike', () => {
    const shape = (views: readonly ProjectView[], sheets: readonly ProjectSheet[]) => ({
      plans: views.filter((v): v is Plan => v.kind === 'plan' && v.discipline === 'foundation').map((v) => ({
        name: v.name, level: { name: v.level.name, elevation: v.level.elevation, storeyGlobalIds: v.level.storeyGlobalIds },
        cutHeight: v.cutHeight, viewDepth: v.viewDepth, orientation: v.orientation, graphics: v.graphics, scale: v.scale,
      })),
      sheets: sheets.filter((s) => s.number.startsWith('A-1')).map((s) => [s.number, s.name, ...(s.viewports ?? []).map((vp) => views.find((v) => v.id === vp.viewId)?.name)]),
    });
    const mine = shape(app, useProjectStore.getState().sheets);
    assert.deepEqual(mine, shape(engine.document.views, engine.document.sheets));
    assert.deepEqual(mine.plans.map((p) => [p.name, p.level.name]), [['Foundation Plan - Ground floor', 'Ground floor']]);
    assert.deepEqual(mine.sheets, [['A-101', 'Floor plans', 'Ground floor', 'First floor'], ['A-102', 'Foundation Plan - Ground floor', 'Foundation Plan - Ground floor']]);
  });

  // Last: it adds to the project the tests above read.
  it('a second plan of the ground floor, made later, gets the depth when the set is made whole again; the first keeps its own', () => {
    const ground = planOf(app, 'Ground floor');
    const id = addProjectView({ kind: 'plan', name: 'Ground floor, furniture', cutHeight: 0.9, level: { ...ground.level }, orientation: 'building' });
    ensureDrawingSet(opened.meshes, opened.extent);
    const views = useProjectStore.getState().views;
    assert.equal(views.find((v) => v.id === id)?.viewDepth, 1.71);
    assert.equal(planOf(views, 'Ground floor').viewDepth, 2.01);
    assert.equal(planOf(views, 'First floor').viewDepth, undefined);
  });
});

describe('a stray footing far below the building does not set the depth of the Wall\'s ground plan (#1031)', { skip: planModelMissing(FAR) }, () => {
  let app: ProjectView[];
  let opened: { meshes: MeshData[]; extent: AxisBounds };

  before(async () => {
    opened = await openOnTheWall(FAR);
    app = useProjectStore.getState().views;
  });

  it('the premise: three footings are loaded, and the set\'s extent is framed without the far one', () => {
    assert.equal(new Set(opened.meshes.filter((m) => m.ifcType === 'IfcFooting').map((m) => m.expressId)).size, 3);
    const framing = buildingFraming(useProjectStore.getState().levels, opened.meshes);
    assert.deepEqual(framing.far.map((f) => f.label), ['Stray footing']);
    assert.equal(new Set(framing.framed.filter((m) => m.ifcType === 'IfcFooting').map((m) => m.expressId)).size, 2);
    assert.ok(Math.abs(opened.extent.min.y + 0.8) < 1e-4, `the extent ends at the footings' underside, got ${opened.extent.min.y}`);
  });

  it('the ground plan sees 0.8 m below its floor, not 60 m, as the engine\'s does', async () => {
    assert.equal(planOf(app, 'Ground floor').viewDepth, 2.01);
    assert.equal(planOf((await engineSet(FAR)).document.views, 'Ground floor').viewDepth, 2.01);
  });
});

describe('a saved set reopened on a model with footings keeps every sheet number and id: no foundation plan in the starting set is added to it', { skip: planModelMissing(FIXTURE) }, () => {
  it('the Wall does not lay the set out again, and making it whole adds no foundation plan', async () => {
    // A project saved before the starting set drew a foundation plan: the engine's set of the same model without one.
    const model = await openModel(new Uint8Array(readFileSync(FIXTURE)));
    assert.equal(model.footingsOrPiles, true, 'the premise: the model has footings');
    const saved = generateDefaultSet({ ...model, footingsOrPiles: false });
    assert.ok(saved, 'the engine lays out a set');
    assert.equal(saved.document.views.some((v) => v.kind === 'plan' && v.discipline), false, 'the saved set has no foundation plan');

    await loadPlanModel(FIXTURE);
    resetProject();
    loadProjectDocument(parseProjectFile(JSON.stringify({ ...saved.document, format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION })));
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const sheetRows = () => useProjectStore.getState().sheets.map((s) => [s.id, s.number, s.name]);
    const hung = () => new Map(useProjectStore.getState().sheets.map((s) => [s.id, (s.viewports ?? []).map((vp) => vp.viewId)]));
    const before = { sheets: sheetRows(), hung: hung(), views: useProjectStore.getState().views.map((v) => v.id) };
    assert.deepEqual(before.sheets.map((r) => r[1]), saved.document.sheets.map((s) => s.number), 'opened as saved');

    const { models, geometryResult } = useViewerStore.getState();
    const meshes = [...models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(extent, 'the app measures the building');
    assert.equal(startDrawingSet(meshes, extent), false, 'a saved set is not laid out again');
    assert.deepEqual({ sheets: sheetRows(), hung: hung() }, { sheets: before.sheets, hung: before.hung });

    ensureDrawingSet(meshes, extent);
    const after = useProjectStore.getState();
    assert.deepEqual(after.views.filter((v) => v.kind === 'plan' && v.discipline).map((v) => v.name), [], 'no foundation plan');
    assert.deepEqual(sheetRows().slice(0, before.sheets.length), before.sheets, 'every sheet keeps its id, number and name');
    for (const [id, views] of before.hung) assert.deepEqual(hung().get(id)?.slice(0, views.length), views, `${id} keeps its views`);
    assert.deepEqual(after.views.map((v) => v.id).slice(0, before.views.length), before.views, 'every view keeps its id');
  });
});
