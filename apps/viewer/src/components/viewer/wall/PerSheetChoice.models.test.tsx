/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Drawings per sheet: two / as many as fit" where the set arrives, on the demo block: the sheets are laid out again the other way with
 * the same views, a change that is no undo step, and the choice goes once somebody has worked on the set.
 */

import '@/test/setup-dom.js';
import { after, before, beforeEach, afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { act } from 'react';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory, undoDrafts } from '@/drafting/draft-store';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { annotateSet } from '@/annotate-set/annotate-set';
import { ALL_CHOICES } from '@/annotate-set/choices';
import type { ModelExtent } from '@/project/drawing-set';
import { restartDrawingSet } from '@/project/drawing-set-actions';
import { modelLevels } from '@/project/model-levels';
import { renameProjectItem, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { publishSetExtent } from '@/project/set-extent';
import { startSet } from '@/set-template/start';
import { stopWallFill, wallFillRunning } from '@/wall/wall-fill';
import { loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { cleanup, click, press, render } from '@/test/render.js';
import { useViewerStore } from '@/store';
import { WallIntro } from './WallIntro';

const BLOC = fileURLToPath(new URL('../../../../public/samples/bloc-p4.ifc', import.meta.url));

describe('drawings per sheet, where the set arrives', { skip: planModelMissing(BLOC) }, () => {
  let model: LoadedPlanModel;
  let extent: ModelExtent;
  let hung = 0;
  const meshes = () => [...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
  const sheets = () => useProjectStore.getState().sheets.map((s) => `${s.number} ${(s.viewports ?? []).length}`);
  const laidOut = () => useProjectStore.getState().sheets.map((s) => [s.number, s.name, s.paper, s.columns, (s.viewports ?? []).map((vp) => [vp.viewId, vp.x, vp.y, vp.scale])]);
  const radios = (ui: HTMLElement) => [...ui.querySelectorAll<HTMLInputElement>('[data-testid="per-sheet"] input')];
  const intro = () => render(<WallIntro modelName="bloc-p4.ifc" extent={extent} onHang={() => { hung++; }} />);
  const TWO = ['A-101 2', 'A-102 2', 'A-103 1', 'A-201 2', 'A-202 2', 'A-301 2'];
  const FIT = ['A-101 4', 'A-102 1', 'A-201 4', 'A-301 2'];

  before(async () => { model = await loadPlanModel(BLOC); });
  beforeEach(() => {
    hung = 0;
    resetProject();
    clearDraftHistory();
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const { models, geometryResult } = useViewerStore.getState();
    const measured = setExtent(useProjectStore.getState().levels, meshes(), mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(measured);
    extent = measured;
    publishSetExtent(extent);
    assert.ok(startSet(meshes(), extent));
  });
  afterEach(() => { cleanup(); stopWallFill(); });
  after(() => publishSetExtent(null));

  it('starts at two, gathers the drawings on fewer sheets when asked, and goes back to the very same set', () => {
    const views = useProjectStore.getState().views, two = laidOut();
    const ui = intro();
    assert.deepEqual(sheets(), TWO);
    assert.deepEqual(radios(ui).map((r) => r.checked), [true, false]);

    click(radios(ui)[1]);
    assert.deepEqual(sheets(), FIT);
    assert.deepEqual(radios(ui).map((r) => r.checked), [false, true]);
    assert.equal(useProjectStore.getState().views, views, 'the views stay');
    assert.equal(undoDrafts(), false, 'the starting state is no undo step');
    press(radios(ui)[1], 'Enter');
    assert.equal(hung, 0, 'its keys are its own');

    click(radios(ui)[0]);
    assert.deepEqual(laidOut(), two);
  });

  it('has the new sheets drawn in the background, like the ones it started with', () => {
    const ui = render(<WallIntro modelName="bloc-p4.ifc" extent={extent} onHang={() => undefined} onOpenSheet={() => undefined} />);
    stopWallFill(); // the first fill is done
    click(radios(ui)[1]);
    assert.ok(wallFillRunning());
  });

  it('is kept when another model arrives and the set is laid out again', () => {
    click(radios(intro())[1]);
    act(() => { useProjectStore.setState((s) => ({ models: [...s.models, { key: 'n', name: 'n' }] })); });
    act(() => { assert.ok(restartDrawingSet(meshes(), extent)); });
    assert.deepEqual(sheets(), FIT);
  });

  it('goes once somebody has worked on the set', () => {
    const ui = intro();
    assert.equal(radios(ui).length, 2);
    act(() => renameProjectItem(useProjectStore.getState().sheets[0].id, 'Mine'));
    assert.equal(radios(ui).length, 0);
  });

  it('annotates the gathered set on the paper it is on, its drawings still in line', async () => {
    click(radios(intro())[1]);
    // The sections of this fixture's drawings are in another frame, so their sheet is left out (`sheet-room.models.test.tsx`).
    const papers = () => useProjectStore.getState().sheets.filter((s) => s.series === 'plans' || s.series === 'elevations').map((s) => s.paper);
    const laid = papers();
    await act(async () => { await annotateSet({ choices: ALL_CHOICES, mode: 'undoable', drawingOf: async (view) => ({ drawing: await model.planOf(view) }) }); });
    assert.deepEqual(papers(), laid, 'no larger paper');
    const [a, b, c, d] = useProjectStore.getState().sheets.find((s) => s.number === 'A-101')!.viewports!;
    assert.deepEqual([a.x, b.x, a.y, c.y], [c.x, d.x, b.y, d.y]);
  });
});
