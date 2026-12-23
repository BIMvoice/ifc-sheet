/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A structural, foundation and roof plan from the command line and the MCP server (`generateViewDrawings`, what `sheetGraphics`
 * draws from) against the app's: both leave out the same elements. The one cut is shown by the app's path twice: the full floor
 * plan with the view's own omit predicate (`viewOmits`), and the engine's plan as it comes, with nothing more left out than what
 * a plan draws from symbols. Every line and cut face must then be the same.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isSiteType, type Drawing2D } from '@ifc-lite/drawing-2d';
import { storeyFloorsOf } from '@bimvoice/ifcsheet';
import { generateViewDrawings, openModel, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { defaultDisciplineLevel, DISCIPLINE_IDS, disciplineViewFor, type DisciplineId } from './discipline-views';
import { drawingShownBy } from './view-shown';
import type { PlanProjectView, ProjectView } from './types';

const fixture = (name: string) => fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url));

/** Per model, the storey its structural plan is of, and what each plan must keep (so equal and empty does not pass for equal). */
const MODELS: { path: string; structuralOn: string; keeps: Partial<Record<DisciplineId, string[]>> }[] = [
  { path: FZK_HAUS, structuralOn: 'Erdgeschoss', keeps: { foundation: ['Bodenplatte'], roof: ['Dach-1', 'Dach-2'] } },
  {
    path: fixture('disciplines.ifc'), structuralOn: 'Ground floor',
    keeps: { structural: ['Upper wall', 'Column'], foundation: ['Footing 1', 'Footing 2', 'Foundation wall', 'Ground slab'], roof: [] },
  },
  { path: fileURLToPath(new URL('../../public/samples/bloc-p4.ifc', import.meta.url)), structuralOn: 'Parter', keeps: {} },
];

for (const { path, structuralOn, keeps } of MODELS) {
  describe(`discipline plans of ${path.split('/').pop()}, app against engine`, { skip: planModelMissing(path) }, () => {
    let app: LoadedPlanModel;
    let engine: OpenedModel;
    before(async () => {
      app = await loadPlanModel(path);
      engine = await openModel(new Uint8Array(readFileSync(path)));
    });

    const cutByEngine = async (view: ProjectView): Promise<Drawing2D> => {
      const floors = storeyFloorsOf(engine.buildingMeshes, engine.dataStore.spatialHierarchy);
      const site = engine.meshes.filter((m) => isSiteType(m.ifcType));
      const drawings = await generateViewDrawings([view], engine.buildingMeshes, app.levels, engine.extent!, (_v, e) => { throw e; }, undefined, floors, [], engine.dataStore, undefined, site);
      const drawing = drawings.get(view.id);
      assert.ok(drawing, 'the engine drew the plan');
      return drawing;
    };
    const planOf = (id: DisciplineId): PlanProjectView => {
      const level = id === 'structural' ? app.levels.find((l) => l.name === structuralOn) : defaultDisciplineLevel(id, app.levels);
      assert.ok(level, `a storey for the ${id} plan`);
      return { ...disciplineViewFor(id, level, []), createdAt: 0 } as PlanProjectView;
    };

    for (const id of DISCIPLINE_IDS) {
      it(`keeps the same elements in the ${id} plan`, async () => {
        const view = planOf(id);
        const { discipline: _discipline, ...plain } = view;
        const full = await cutByEngine(plain);
        const cut = await cutByEngine(view);
        const inApp = await app.planOf(view, { cut: full });
        const inEngine = await app.planOf(view, { cut, omits: id === 'roof' ? 'none' : 'main' });
        assert.deepEqual([...app.drawnNames(inEngine)].sort(), [...app.drawnNames(inApp)].sort());
        assert.deepEqual([...app.drawnIds(inEngine)].sort(), [...app.drawnIds(inApp)].sort());
        assert.equal(inEngine.lines.length, inApp.lines.length, 'lines');
        assert.equal(inEngine.cutPolygons.length, inApp.cutPolygons.length, 'cut faces');
        // Both are framed on what is left.
        assert.deepEqual(cut.bounds, drawingShownBy(view, full, app.levels).bounds);
        for (const name of keeps[id] ?? []) assert.ok(app.drawnNames(inEngine).has(name), `${name} is drawn`);
        // The plan without its discipline draws more: the comparison is not of two unfiltered plans.
        assert.ok(app.drawnIds(full).size > app.drawnIds(cut).size, 'the discipline leaves elements out');
      });
    }
  });
}
