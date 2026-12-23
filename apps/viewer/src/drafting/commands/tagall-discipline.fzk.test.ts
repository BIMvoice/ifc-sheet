/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TAGALL, and so "Annotate the set", on a discipline plan of AC20-FZK-Haus tags only what the plan draws. The drawing a view stores
 * holds every element the plane cuts, so a structural plan got a tag for each door, window and room of its floor, none of which it shows.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GeometryResult } from '@ifc-lite/geometry';
import { runCommandOnView, type AnnotatableView } from '@/annotate-set/run-view';
import { draftsOfView } from '@/drafting/draft-store';
import { labelElementByGlobalId } from '@/labels/label-element';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { defaultDisciplineLevel, DISCIPLINE_IDS, disciplineViewFor, type DisciplineId } from '@/project/discipline-views';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { planViewFor } from '@/project/view-defaults';
import { drawingShownBy } from '@/project/view-shown';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';

describe('TAGALL on a discipline plan of FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  let model: LoadedPlanModel;
  before(async () => {
    model = await loadPlanModel(FZK_HAUS);
    const [loaded] = [...useViewerStore.getState().models.values()];
    publishDrawingRuntime({ geometryResult: loaded.geometryResult as GeometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => undefined, isRegenerating: false });
  });

  const viewOf = (id: string) => useProjectStore.getState().views.find((v) => v.id === id) as AnnotatableView;

  /** Run TAGALL on the view `id`, drawn as its host stores it. */
  async function tag(id: string) {
    const view = viewOf(id);
    const drawing = drawingShownBy(view, await model.planOf(view, { omits: 'none', references: true }), model.levels);
    assert.ok(drawing);
    runCommandOnView(view, drawing, 'tagall');
  }

  /** How many labels of a door, a window and a room the view carries. */
  function carried(id: string) {
    const classes = draftsOfView(id).filter((d) => d.params.labelOf).map((d) => labelElementByGlobalId(String(d.params.labelOf))?.className());
    const count = (name: string) => classes.filter((c) => c?.startsWith(name)).length; // IfcDoorStandardCase too
    return { door: count('IfcDoor'), window: count('IfcWindow'), room: count('IfcSpace') };
  }

  async function tagged(make: () => Parameters<typeof addProjectView>[0]) {
    resetProject();
    useProjectStore.setState({ levels: model.levels });
    const id = addProjectView(make());
    await tag(id);
    return { id, counts: carried(id) };
  }
  const ground = () => [...model.levels].sort((a, b) => a.elevation - b.elevation)[0];
  const floorPlan = () => ({ ...planViewFor(ground(), [], 0, model.levels), auto: false });

  it('a floor plan gets its doors, windows and rooms tagged', async () => {
    assert.deepEqual((await tagged(floorPlan)).counts, { door: 8, window: 10, room: 6 });
  });

  it('a structural and a foundation plan, which draw none of them, get no tag', async () => {
    for (const id of ['structural', 'foundation'] as const) {
      assert.deepEqual((await tagged(() => disciplineViewFor(id, ground(), []))).counts, { door: 0, window: 0, room: 0 }, id);
    }
  });

  it('each gets as many door and window tags as it is painted with', async () => {
    for (const discipline of DISCIPLINE_IDS as readonly DisciplineId[]) {
      const { id, counts } = await tagged(() => disciplineViewFor(discipline, defaultDisciplineLevel(discipline, model.levels) ?? ground(), []));
      const painted = [...model.drawnIds(await model.planOf(viewOf(id)))].map(model.classOf);
      assert.deepEqual([counts.door, counts.window], ['IfcDoor', 'IfcWindow'].map((c) => painted.filter((p) => p.startsWith(c)).length), discipline);
    }
  });

  it('the tags a discipline plan already carries stay as they are', async () => {
    const { id } = await tagged(floorPlan);
    const placed = structuredClone(draftsOfView(id));
    assert.equal(placed.length, 24);
    useProjectStore.setState((s) => ({ views: s.views.map((v) => (v.id === id ? { ...v, discipline: 'structural' as const } : v)) as typeof s.views }));
    await tag(id);
    assert.deepEqual(draftsOfView(id), placed);
  });
});
