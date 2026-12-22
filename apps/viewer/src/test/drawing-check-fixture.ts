/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * AC20-FZK-Haus with the set the Wall lays out for it, for the tests of the drawing check (#994): the real model through the real
 * loader (`loadPlanModel`), named as its file is (the command line names a model by its file), and two plain texts drawn on top of
 * each other on A-101's plan, which the check lists as text over text and can fix by itself.
 */

import assert from 'node:assert/strict';
import { basename } from 'node:path';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory, commitDrafts, newDraft } from '@/drafting/draft-store';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { addLayer } from '@/project/drafting-standards';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { modelLevels } from '@/project/model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { useViewDrawings } from '@/project/view-drawings';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, type LoadedPlanModel } from './discipline-plan-fixture';

/** The house loaded into the viewer's store under its file's name. */
export async function loadHouse(): Promise<LoadedPlanModel> {
  const model = await loadPlanModel(FZK_HAUS);
  useViewerStore.setState((s) => ({ models: new Map([...s.models].map(([key, m]) => [key, { ...m, name: basename(FZK_HAUS) }])) }));
  return model;
}

/** A new project with the set the Wall lays out for the house. */
export function layOutHouseSet(): void {
  resetProject();
  syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
  layOutLoadedSet();
}

/** The set the Wall lays out for the models loaded now, on the project as it stands (its models and levels already read): one model or several. */
export function layOutLoadedSet(): void {
  clearDraftHistory();
  useViewDrawings.setState({ byView: {} });
  const { models, geometryResult } = useViewerStore.getState();
  const meshes = [...models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
  const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
  assert.ok(startDrawingSet(meshes, extent), 'the Wall lays out a set');
}

/** Two plain texts at one place on A-101's plan, on a layer of their own; returns their ids, the first drawn first. History is cleared after. */
export function drawTextOverText(): { viewId: string; ids: [string, string] } {
  const { sheets, views } = useProjectStore.getState();
  const sheet = sheets.find((s) => s.number === 'A-101');
  const vp = sheet?.viewports?.find((v) => views.find((w) => w.id === v.viewId)?.kind === 'plan');
  assert.ok(vp?.center, 'A-101 prints a plan that keeps its centre');
  const layerId = addLayer('A-ANNO-NOTE');
  const { viewId, center } = vp;
  const text = (words: string) => newDraft(viewId, layerId, { type: 'text', p: { x: center.x, y: center.y }, text: words, height: 0.25, rotation: 0 });
  const [a, b] = [text('FIRST NOTE'), text('SECOND NOTE')];
  commitDrafts([...useProjectStore.getState().drafts, a, b]);
  clearDraftHistory();
  return { viewId, ids: [a.id, b.id] };
}

/**
 * A short plain text across the edge of a cut face that faces `+x` (`box` is the face's box on the view's drawing, metres), on a
 * layer of its own: its baseline starts just inside the face and runs out over the edge, at mid height, so it crosses that edge
 * and no other. The check lists it as a text over a cut outline. History is cleared after.
 */
export function drawTextOverCutEdge(viewId: string, box: { minY: number; maxX: number; maxY: number }, words: string): string {
  const layerId = addLayer('A-ANNO-NOTE');
  const note = newDraft(viewId, layerId, { type: 'text', p: { x: box.maxX - 0.04, y: (box.minY + box.maxY) / 2 }, text: words, height: 0.1, rotation: 0 });
  commitDrafts([...useProjectStore.getState().drafts, note]);
  clearDraftHistory();
  return note.id;
}
