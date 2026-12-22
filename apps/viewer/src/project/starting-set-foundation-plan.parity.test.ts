/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The foundation plan in the starting set draws the same elements in `ifcsheet build` as in the app. The engine cuts it as
 * it cuts every view of a sheet (`generateViewDrawings`, which `sheetGraphics` draws with) and leaves out what the
 * discipline does not keep through the filter the app's plans are drawn with (`discipline-filter.ts`; the app's
 * `viewOmits`). IfcOpenHouse has one storey at ±0.00 and one strip footing: its foundation plan is cut at 1 m through the
 * four walls and draws the footing alone. Before the engine applied the filter, `ifcsheet build` drew the walls cut there.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateDefaultSet, storeyFloorsOf, type DefaultSet } from '@bimvoice/ifcsheet';
import { generateViewDrawings, openModel, sheetGraphics, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import { loadPlanModel, OPEN_HOUSE, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import type { PlanProjectView } from './types';

const WALLS = ['South wall', 'North wall', 'East wall', 'West wall'];

describe('the foundation plan in the starting set of IfcOpenHouse: the app and `ifcsheet build` draw the same elements', { skip: planModelMissing(OPEN_HOUSE) }, () => {
  let app: LoadedPlanModel;
  let engine: OpenedModel;
  let set: DefaultSet;
  let plan: PlanProjectView;

  before(async () => {
    app = await loadPlanModel(OPEN_HOUSE);
    engine = await openModel(new Uint8Array(readFileSync(OPEN_HOUSE)));
    const made = generateDefaultSet(engine);
    assert.ok(made, 'the engine lays out a set');
    set = made;
    const found = set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan' && v.discipline === 'foundation');
    assert.equal(found.length, 1, 'the premise: the footing gives the starting set a foundation plan');
    [plan] = found;
  });

  it('lists the same elements: the footing, and none of the walls its cut passes through', async () => {
    const mine = app.drawnNames(await app.planOf(plan));
    const floors = storeyFloorsOf(engine.buildingMeshes, engine.dataStore?.spatialHierarchy);
    const cut = (await generateViewDrawings([plan], engine.buildingMeshes, set.levels, engine.extent!, (_v, e) => { throw e; }, () => {}, floors, [], engine.dataStore)).get(plan.id);
    assert.ok(cut, 'the engine draws the plan');
    // The engine's drawing shown as the app shows a drawing, with nothing more left out: what `ifcsheet build` puts on the sheet.
    const theirs = app.drawnNames(await app.planOf(plan, { cut, omits: 'none' }));
    assert.deepEqual([...theirs].sort(), [...mine].sort());
    assert.deepEqual([...mine], ['Footing']);
    // The premise of the filter: the plan's cut passes through the walls, which a plan without it draws.
    const unfiltered = app.drawnNames(await app.planOf(plan, { omits: 'none' }));
    assert.ok(WALLS.some((w) => unfiltered.has(w)), `the cut passes through the walls (drawn without the filter: ${[...unfiltered].join(', ')})`);
  });

  it('pens the same classes on its sheet: `sheetGraphics` draws the footing and no wall', async () => {
    const own = set.document.sheets.find((s) => (s.viewports ?? []).some((vp) => vp.viewId === plan.id));
    assert.ok(own, 'the foundation plan is on a sheet');
    assert.equal(own.viewports?.length, 1, 'a sheet of its own');
    const sheet = (await sheetGraphics(set, engine, { dxf: { byElement: true } })).find((g) => g.sheetId === own.id);
    assert.ok(sheet, 'the engine draws the sheet');
    const penned = new Set(sheet.pens.flatMap((p) => (p.ifcType ? [p.ifcType] : [])));
    assert.deepEqual([...penned].sort(), [...app.drawnClasses(await app.planOf(plan))].sort());
    assert.deepEqual([...penned], ['IfcFooting']);
  });
});
