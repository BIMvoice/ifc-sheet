/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Annotating this drawing, this sheet or chosen drawings on the demo block (#989): the real annotate-set path runs on
 * the scope's views only, every other view keeps the drafts it had, a view on two sheets is annotated once, and the
 * run is one undo step.
 */

import '@/test/setup-dom.js';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory, draftsOfView, undoDrafts } from '@/drafting/draft-store';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { modelLevels } from '@/project/model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import { startSet } from '@/set-template/start';
import { cleanup } from '@/test/render.js';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { useViewerStore } from '@/store';
import { targetViews } from './annotate-set';
import { ALL_CHOICES } from './choices';
import { chooseScope, resetScope, tickDrawing, useAnnotateWhere, currentScope } from './scope';
import { runAnnotateSet, useAnnotatePanel } from './store';
import type { AnnotatableView } from './run-view';

const BLOC = fileURLToPath(new URL('../../public/samples/bloc-p4.ifc', import.meta.url));

describe('annotate this drawing, this sheet or chosen drawings (#989)', { skip: planModelMissing(BLOC) }, () => {
  let model: LoadedPlanModel;
  const drawings = new Map<string, Awaited<ReturnType<LoadedPlanModel['planOf']>>>();

  async function layOutSet(): Promise<AnnotatableView[]> {
    resetProject();
    clearDraftHistory();
    resetScope();
    useViewDrawings.setState({ byView: {} });
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const { models, geometryResult } = useViewerStore.getState();
    const meshes = [...models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(startSet(meshes, extent), 'the Wall lays out a set');
    const views = targetViews(ALL_CHOICES);
    for (const view of views) await holdDrawing(view);
    return views;
  }

  async function holdDrawing(view: ProjectView): Promise<void> {
    const key = `${view.kind}:${view.name}`;
    let drawing = drawings.get(key);
    if (!drawing) {
      drawing = await model.planOf(view);
      drawings.set(key, drawing);
    }
    useViewDrawings.setState((s) => ({ byView: { ...s.byView, [view.id]: { ...EMPTY_VIEW_DRAWING, drawing, status: 'ready' } } }));
  }

  /** Two sheets: the first holds a plan and an elevation, the second the same plan again and a section. */
  function hangOnSheets(plan: ProjectView, elevation: ProjectView, section: ProjectView): void {
    const vp = (id: string, viewId: string) => ({ id, viewId, x: 0, y: 0, scale: 100 });
    const sheets = [
      { id: 's1', name: 'First', number: 'A-1', series: 'plans', viewports: [vp('v1', plan.id), vp('v2', elevation.id)] },
      { id: 's2', name: 'Second', number: 'A-2', series: 'plans', viewports: [vp('v3', plan.id), vp('v4', section.id)] },
    ] as unknown as ProjectSheet[];
    useProjectStore.setState({ sheets });
  }

  before(async () => {
    model = await loadPlanModel(BLOC);
    const geometryResult = [...useViewerStore.getState().models.values()][0].geometryResult;
    publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
  });
  after(() => publishDrawingRuntime(null));
  beforeEach(() => {
    useAnnotatePanel.setState({ on: { tagall: true, dimall: true, levelall: true }, running: null, summary: null, problem: null });
    useAnnotateWhere.setState({ sheetId: null, drawingIds: [] });
  });
  afterEach(() => {
    cleanup();
    resetScope();
    useAnnotateWhere.setState({ sheetId: null, drawingIds: [] });
    useViewDrawings.setState({ byView: {} });
  });

  /** The drafts of every view, to see which ones a run touched. */
  const counts = (views: readonly ProjectView[]): Record<string, number> => Object.fromEntries(views.map((v) => [v.id, draftsOfView(v.id).length]));
  const kindsOf = (views: readonly AnnotatableView[]) => ({
    plan: views.find((v) => v.kind === 'plan')!,
    elevation: views.find((v) => v.kind === 'elevation')!,
    section: views.find((v) => v.kind === 'section')!,
  });

  it('this drawing: only the drawing in front gets annotations, every other view keeps what it had, and one Undo takes it back', async () => {
    const views = await layOutSet();
    const { plan, elevation, section } = kindsOf(views);
    hangOnSheets(plan, elevation, section);
    useAnnotateWhere.setState({ sheetId: 's1', drawingIds: [plan.id] });
    assert.equal(currentScope().scope, 'drawing', 'inside a sheet with a drawing chosen the default is that drawing');
    const before = counts(views);
    const start = useProjectStore.getState().drafts;
    clearDraftHistory();
    await runAnnotateSet();
    const summary = useAnnotatePanel.getState().summary!;
    assert.deepEqual(summary.views.map((v) => v.viewId), [plan.id]);
    assert.ok(summary.added > 0);
    const after = counts(views);
    assert.ok(after[plan.id] > before[plan.id], 'the drawing got annotations');
    for (const v of views) if (v.id !== plan.id) assert.equal(after[v.id], before[v.id], `${v.name} is untouched`);
    assert.equal(undoDrafts(), true);
    assert.deepEqual(useProjectStore.getState().drafts, start, 'one Undo takes the run back');
    assert.equal(undoDrafts(), false, 'and it was the only step');
  });

  it('this sheet: its drawings, and a drawing on two sheets once; the other sheet\'s own drawings are untouched', async () => {
    const views = await layOutSet();
    const { plan, elevation, section } = kindsOf(views);
    hangOnSheets(plan, elevation, section);
    useAnnotateWhere.setState({ sheetId: 's1', drawingIds: [] });
    assert.equal(currentScope().scope, 'sheet', 'inside a sheet with no drawing chosen the default is the sheet');
    const before = counts(views);
    await runAnnotateSet();
    const ran = useAnnotatePanel.getState().summary!.views.map((v) => v.viewId).sort();
    assert.deepEqual(ran, [plan.id, elevation.id].sort());
    const after = counts(views);
    for (const v of views) if (v.id !== plan.id && v.id !== elevation.id) assert.equal(after[v.id], before[v.id], `${v.name} is untouched`);
    // Chosen across both sheets: the plan hangs on each, and is annotated once.
    chooseScope('chosen');
    tickDrawing(plan.id, true);
    tickDrawing(section.id, true);
    const second = currentScope();
    assert.deepEqual([...second.viewIds!].sort(), [plan.id, section.id].sort());
  });

  it('chosen drawings: only the ticked ones, the number is the one the run reports, and the whole set is the others', async () => {
    const views = await layOutSet();
    const { plan, elevation, section } = kindsOf(views);
    hangOnSheets(plan, elevation, section);
    chooseScope('chosen');
    tickDrawing(elevation.id, true);
    tickDrawing(section.id, true);
    assert.equal(targetViews(ALL_CHOICES, currentScope().viewIds).length, 2, 'the panel says two drawings before it runs');
    const before = counts(views);
    await runAnnotateSet();
    assert.deepEqual(useAnnotatePanel.getState().summary!.views.map((v) => v.viewId).sort(), [elevation.id, section.id].sort());
    const after = counts(views);
    for (const v of views) if (v.id !== elevation.id && v.id !== section.id) assert.equal(after[v.id], before[v.id], `${v.name} is untouched`);
    // The set, asked for outright (the intro's button), is every view whatever the panel was left on.
    await runAnnotateSet('set');
    assert.equal(useAnnotatePanel.getState().summary!.views.length, views.length);
  });
});
