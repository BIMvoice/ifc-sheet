/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "What is missing" on a discipline plan of AC20-FZK-Haus asks for tags and labels only on what the plan draws. The drawing a view
 * stores holds every element the plane cuts, so a structural plan was asked for a tag on each door and window of its floor and a label
 * on each room, none of which it shows.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GeometryResult } from '@ifc-lite/geometry';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { defaultDisciplineLevel, DISCIPLINE_IDS, disciplineViewFor, type DisciplineId } from '@/project/discipline-views';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { planViewFor } from '@/project/view-defaults';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import { drawingShownBy } from '@/project/view-shown';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing, wallsStatedNotBearing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import type { ProjectView } from '@/project/types';
import { currentFindings } from './collect.js';

describe('what is missing from a discipline plan of FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  let model: LoadedPlanModel;
  before(async () => {
    model = await loadPlanModel(FZK_HAUS);
    const [loaded] = [...useViewerStore.getState().models.values()];
    publishDrawingRuntime({ geometryResult: loaded.geometryResult as GeometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => undefined, isRegenerating: false });
  });

  /** How many doors, windows and rooms the list asks for on `make`'s plan, alone on a sheet and drawn as its host stores it; and the view. */
  async function asked(make: () => Parameters<typeof addProjectView>[0]) {
    resetProject();
    useProjectStore.setState({ levels: model.levels });
    const id = addProjectView(make());
    const view = useProjectStore.getState().views.find((v) => v.id === id) as ProjectView;
    useProjectStore.setState({ sheets: [{ id: 's', number: 'A-1', name: 'Plan', createdAt: 0, viewports: [{ id: 'vp', viewId: id, x: 0, y: 0, scale: 100, width: 0, height: 0, center: null }] }] as never });
    useViewDrawings.setState({ byView: { [id]: { ...EMPTY_VIEW_DRAWING, status: 'ready', drawing: drawingShownBy(view, await model.planOf(view, { omits: 'none', references: true }), model.levels) } } });
    const found = currentFindings();
    assert.ok(!found.some((f) => f.kind === 'planNotDrawn'));
    const count = (what: string) => found.find((f) => f.params.what === what)?.guids?.length ?? 0;
    return { view, dimensions: found.some((f) => f.kind === 'planNoDimensions'), counts: { door: count('door'), window: count('window'), room: count('room') } };
  }
  const ground = () => [...model.levels].sort((a, b) => a.elevation - b.elevation)[0];

  it('a floor plan is asked for its doors, windows and rooms', async () => {
    const { counts, dimensions } = await asked(() => ({ ...planViewFor(ground(), [], 0, model.levels), auto: false }));
    assert.deepEqual(counts, { door: 8, window: 10, room: 6 });
    assert.equal(dimensions, true);
  });

  it('a structural and a foundation plan, which draw none of them, are asked for none', async () => {
    for (const id of ['structural', 'foundation'] as const) {
      assert.deepEqual((await asked(() => disciplineViewFor(id, ground(), []))).counts, { door: 0, window: 0, room: 0 }, id);
    }
  });

  it('a structural plan is asked for dimensions when it shows walls: those of a house that does not say which bear, none stated FALSE', async () => {
    assert.equal((await asked(() => disciplineViewFor('structural', ground(), []))).dimensions, true);
    const back = wallsStatedNotBearing(model);
    assert.equal((await asked(() => disciplineViewFor('structural', ground(), []))).dimensions, false);
    back();
  });

  it('each is asked for as many doors and windows as it is painted with', async () => {
    for (const id of DISCIPLINE_IDS as readonly DisciplineId[]) {
      const { view, counts } = await asked(() => disciplineViewFor(id, defaultDisciplineLevel(id, model.levels) ?? ground(), []));
      const painted = [...model.drawnIds(await model.planOf(view))].map(model.classOf);
      assert.deepEqual([counts.door, counts.window], ['IfcDoor', 'IfcWindow'].map((c) => painted.filter((p) => p === c).length), id);
    }
  });
});
