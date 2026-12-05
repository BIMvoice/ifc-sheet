/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The original Ground floor plan on a new sheet (reported on the tutorial "Model a Small House and Print the Plan": it
 * could not be put on a sheet, and people made a copy of the view). The starting set of AC20-FZK-Haus hangs the plan
 * on A-101; "Add a drawing" > "Plan of a storey" > Ground floor on a new sheet found that plan, hung nothing (a view
 * hangs on the set once) and said nothing. It now says where the plan is and offers to place it here too, the original
 * view, not a copy.
 */

import '@/test/setup-dom.js';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { cleanup, click, render } from '@/test/render.js';
import { setExtent } from '@/draft-set/body';
import { Toaster } from '@/components/ui/toast';
import { clearDraftHistory } from '@/drafting/draft-store';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { modelLevels } from '@/project/model-levels';
import { addProjectSheet, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { sheetsShowing } from '@/project/sheets';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { SteppedSheet } from './SteppedSheet.js';
import { addDrawingToSheet } from './add-drawing-to-sheet.js';

const button = (ui: HTMLElement, text: RegExp): HTMLButtonElement => {
  const b = [...ui.querySelectorAll('button')].find((x) => text.test(x.textContent ?? ''));
  assert.ok(b, `a button ${text}`);
  return b as HTMLButtonElement;
};

describe('Add a drawing: a plan that is on another sheet already (AC20-FZK-Haus)', { skip: planModelMissing(FZK_HAUS) }, () => {
  before(async () => { await loadPlanModel(FZK_HAUS); });
  beforeEach(() => {
    resetProject();
    clearDraftHistory();
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const meshes = [...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
    const { models, geometryResult } = useViewerStore.getState();
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(startDrawingSet(meshes, extent), 'the starting set is laid out');
  });
  afterEach(() => cleanup());

  it('says where the plan is and places the original view on the new sheet, without making a copy', () => {
    const { levels, views, sheets } = useProjectStore.getState();
    const ground = [...levels].sort((a, b) => a.elevation - b.elevation)[0];
    const plan = views.find((v) => v.kind === 'plan' && !v.site && !v.reflected && v.level.name === ground.name);
    assert.ok(plan, 'the starting set has a plan of the ground floor');
    const home = sheetsShowing(plan.id, sheets);
    assert.equal(home.length, 1, 'it hangs on one sheet, the starting set\'s');
    const sheetId = addProjectSheet('New sheet', 'other');
    const sheet = useProjectStore.getState().sheets.find((s) => s.id === sheetId);
    assert.ok(sheet);
    const meshes = [...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
    const { models, geometryResult } = useViewerStore.getState();
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    const stepped: string[] = [];
    const ui = render(<><Toaster /><SteppedSheet sheet={sheet} extent={extent} proposals={[]} onBack={() => {}} onStep={(id) => stepped.push(id)} /></>);
    click(button(ui, /Add a drawing/));
    const menu = ui.querySelector<HTMLElement>('section[aria-label="Add a drawing"]');
    assert.ok(menu, 'the Add a drawing menu is open');
    click(button(menu, /Plan of a storey/));
    click(button(menu, new RegExp(`^${ground.name}$`)));
    const before = useProjectStore.getState();
    assert.equal(before.sheets.find((s) => s.id === sheetId)?.viewports?.length ?? 0, 0, 'nothing is placed by the choice itself');
    assert.deepEqual(stepped, [], 'and no step to another sheet');
    assert.match(ui.textContent ?? '', new RegExp(`${plan.name} is already on ${home[0].number}`), 'the user is told where the plan is');
    act(() => click(button(ui, /Place it here too/)));
    const after = useProjectStore.getState();
    const vps = after.sheets.find((s) => s.id === sheetId)?.viewports ?? [];
    assert.deepEqual(vps.map((v) => v.viewId), [plan.id], 'the original view is on the new sheet');
    assert.equal(after.views.length, views.length, 'no copy of the view was made');
    assert.equal(sheetsShowing(plan.id, after.sheets).length, 2, 'it is on its first sheet and on the new one');
  });

  it('a 3D view picked again adds another viewport to the sheet, as it did before', () => {
    const { views } = useProjectStore.getState();
    const threeD = views.find((v) => v.kind === '3d');
    assert.ok(threeD, 'the starting set has a 3D view');
    const sheetId = addProjectSheet('New sheet', 'other');
    const twice = () => { addDrawingToSheet(useProjectStore.getState().sheets.find((s) => s.id === sheetId)!, threeD.id, null, () => {}, () => {}, (k) => k); };
    twice();
    twice();
    const vps = useProjectStore.getState().sheets.find((s) => s.id === sheetId)?.viewports ?? [];
    assert.deepEqual(vps.map((v) => [v.viewId, v.scale]), [[threeD.id, 100], [threeD.id, 100]], 'two viewports of the same 3D view, at 1:100');
  });
});
