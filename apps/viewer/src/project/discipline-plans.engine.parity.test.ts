/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A structural, foundation and roof plan from the command line and the MCP server (`generateViewDrawings`, what `sheetGraphics`
 * draws from) against the app's own (`viewDrawing`: the real `useDrawingGeneration` hook, the app's geometry, data store and
 * levels). Both are painted by the app's `planOf`, the app's with the view's own omit predicate (`viewOmits`), the engine's with
 * nothing more left out than what a plan draws from symbols. Every element, line and cut face must then be the same.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isSiteType, type Drawing2D } from '@ifc-lite/drawing-2d';
import { storeyFloorsOf } from '@bimvoice/ifcsheet';
import type { GeometryResult } from '@ifc-lite/geometry';
import { generateViewDrawings, openModel, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { meshFile, viewDrawing } from '@/test/view-drawing-harness';
import { defaultDisciplineLevel, DISCIPLINE_IDS, disciplineViewFor, type DisciplineId } from './discipline-views';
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
    let geometry: GeometryResult;
    before(async () => {
      app = await loadPlanModel(path);
      engine = await openModel(new Uint8Array(readFileSync(path)));
      const meshed = await meshFile(pathToFileURL(path));
      assert.ok(meshed, 'the app meshes the model');
      geometry = meshed;
    });

    const cutByEngine = async (view: ProjectView): Promise<Drawing2D> => {
      const floors = storeyFloorsOf(engine.buildingMeshes, engine.dataStore.spatialHierarchy);
      const site = engine.meshes.filter((m) => isSiteType(m.ifcType));
      const drawings = await generateViewDrawings([view], engine.buildingMeshes, app.levels, engine.extent!, (_v, e) => { throw e; }, undefined, floors, [], engine.dataStore, undefined, site);
      const drawing = drawings.get(view.id);
      assert.ok(drawing, 'the engine drew the plan');
      return drawing;
    };
    const cutByApp = async (view: PlanProjectView): Promise<Drawing2D> => {
      const drawing = await viewDrawing(view, geometry, undefined, undefined, {}, engine.dataStore, app.levels);
      assert.ok(drawing, 'the app drew the plan');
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
        const own = await cutByApp(view);
        const cut = await cutByEngine(view);
        const inApp = await app.planOf(view, { cut: own });
        const inEngine = await app.planOf(view, { cut, omits: id === 'roof' ? 'none' : 'main' });
        assert.deepEqual([...app.drawnNames(inEngine)].sort(), [...app.drawnNames(inApp)].sort());
        assert.deepEqual([...app.drawnIds(inEngine)].sort(), [...app.drawnIds(inApp)].sort());
        for (const visibility of ['visible', 'hidden'] as const) {
          const count = (d: Drawing2D) => d.lines.filter((l) => l.visibility === visibility).length;
          assert.equal(count(inEngine), count(inApp), `${visibility} lines`);
        }
        assert.equal(inEngine.lines.length, inApp.lines.length, 'lines');
        assert.equal(inEngine.cutPolygons.length, inApp.cutPolygons.length, 'cut faces');
        // Both are framed on what is left. The app keeps a plane as a percentage of its bounds, so to a micrometre.
        for (const end of ['min', 'max'] as const) for (const axis of ['x', 'y'] as const) {
          assert.ok(Math.abs(cut.bounds[end][axis] - own.bounds[end][axis]) <= 1e-6, `${end}.${axis}: ${cut.bounds[end][axis]} against ${own.bounds[end][axis]}`);
        }
        // FZK's slab lies under walls the foundation plan leaves out: its edge is drawn solid, in both.
        if (path === FZK_HAUS && id === 'foundation') {
          for (const [side, d] of [['engine', inEngine], ['app', inApp]] as const) {
            assert.ok(d.lines.some((l) => l.visibility === 'visible'), `${side}: the slab has a solid edge`);
            assert.deepEqual(d.lines.filter((l) => l.visibility === 'hidden'), [], `${side}: nothing is dashed`);
          }
        }
        for (const name of keeps[id] ?? []) assert.ok(app.drawnNames(inEngine).has(name), `${name} is drawn`);
        // The plan without its discipline draws more: the comparison is not of two unfiltered plans.
        assert.ok(app.drawnIds(await cutByEngine(plain)).size > app.drawnIds(cut).size, 'the discipline leaves elements out');
      });
    }
  });
}
