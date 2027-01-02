/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { editDrafts, newDraft } from '@/drafting/draft-store';
import { modelLevels } from '@/project/model-levels';
import { loadProjectDocument, projectDocument, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { loadedModels } from '@/project/project-sync';
import { holdsUnvouchedDimensions, noteDimensionsCameWith, noteDimensionsMeasured, noteStateRestored } from '@/project/unvouched-dimensions';
import { FZK_HAUS, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { useWhatChanged } from './baseline.js';
import { currentSnapshot } from './current.js';
import { measureAgain, measureOpenedProject, onAnotherVersion } from './measure-again.js';
import { watchForReference } from './reference.js';

const settled = () => new Promise((r) => setTimeout(r, 1500));

describe('the model a project is measured on', { skip: planModelMissing(FZK_HAUS) }, () => {
  let stop = (): void => {};
  before(async () => { await loadPlanModel(FZK_HAUS, { geometryHashes: true }); });
  beforeEach(() => {
    stop();
    resetProject();
    syncProjectWithModels(loadedModels().refs, modelLevels('m'));
    useWhatChanged.setState({ result: null, continued: null, running: false });
  });
  after(() => stop());
  const planId = () => useProjectStore.getState().views.find((v) => v.kind === 'plan')!.id;
  const dimension = () => newDraft(planId(), '0', { type: 'dimension', variant: 'aligned', a: { x: 0, y: 0 }, b: { x: 3, y: 0 }, at: { x: 1, y: 1 }, height: 0.25 });
  /** The project as one saved on another version of the same model. */
  const savedElsewhere = () => useProjectStore.setState((s) => ({ models: s.models.map((m) => ({ ...m, key: 'another-version' })) }));

  it('is recorded from the first dimension on, and is no change to save', async () => {
    stop = watchForReference(10);
    await settled();
    assert.equal(useProjectStore.getState().modelState, undefined, 'a project with no dimension needs none');
    editDrafts({ add: [dimension()] });
    useProjectStore.setState({ dirty: false });
    await settled();
    assert.ok(useProjectStore.getState().modelState);
    assert.equal(useProjectStore.getState().dirty, false);
  });

  it('is not recorded from a model the project was not measured on', async () => {
    savedElsewhere();
    stop = watchForReference(10);
    editDrafts({ add: [dimension()] });
    await settled();
    assert.equal(useProjectStore.getState().modelState, undefined);
  });

  it('is not recorded for dimensions the project came with and no state, until they are measured', async () => {
    const old = dimension();
    editDrafts({ add: [old] });
    stop = watchForReference(10);
    // As a project file and the autosave come in: it refers to this model, and its figures may be of the one before.
    loadProjectDocument({ ...projectDocument(), modelState: undefined });
    assert.equal(onAnotherVersion(), false);
    await settled();
    assert.equal(useProjectStore.getState().modelState, undefined, 'nobody knows what they were measured on');
    editDrafts({ add: [dimension()] });
    await settled();
    assert.equal(useProjectStore.getState().modelState, undefined, 'one placed now does not vouch for the others');
    await measureAgain();
    await settled();
    assert.ok(useProjectStore.getState().modelState, 'they were measured on this model');
  });

  it('says it once for a project that came so, and a state recorded meanwhile carries it until they are measured', async () => {
    editDrafts({ add: [dimension()] });
    let offers = 0;
    stop = watchForReference(10, () => { offers += 1; });
    loadProjectDocument({ ...projectDocument(), modelState: undefined });
    await settled();
    editDrafts({ add: [dimension()] });
    await settled();
    assert.equal(offers, 1);
    useProjectStore.setState({ modelState: (await currentSnapshot())! });
    assert.equal(useProjectStore.getState().modelState?.unmeasured, true);
    await measureAgain();
    assert.equal(useProjectStore.getState().modelState?.unmeasured, undefined);
  });

  it('a state the browser kept beside an autosave vouches for its dimensions, unless it says it does not', async () => {
    const kept = (await currentSnapshot())!, d = dimension();
    noteDimensionsCameWith({ drafts: [d] });
    noteStateRestored({ ...kept, unmeasured: true });
    assert.equal(holdsUnvouchedDimensions([d]), true);
    noteStateRestored(kept);
    assert.equal(holdsUnvouchedDimensions([d]), false);
  });

  it('an undo of the measuring, or a view whose drawing did not come, leaves the old figures unvouched', () => {
    const [replaced, kept, unread] = [dimension(), dimension(), { ...dimension(), viewId: 'not drawn' }];
    noteDimensionsCameWith({ drafts: [replaced, kept, unread] });
    noteDimensionsMeasured([kept, unread, dimension()], new Set(['not drawn']));
    assert.equal(holdsUnvouchedDimensions([kept, dimension()]), false);
    assert.equal(holdsUnvouchedDimensions([kept, replaced]), true, 'undone: the old one is back');
    assert.equal(holdsUnvouchedDimensions([kept, unread]), true);
  });

  it('is recorded for the dimensions placed after those the project came with are gone', async () => {
    const old = dimension();
    editDrafts({ add: [old] });
    loadProjectDocument({ ...projectDocument(), modelState: undefined });
    stop = watchForReference(10);
    editDrafts({ remove: new Set([old.id]), add: [dimension()] });
    await settled();
    assert.ok(useProjectStore.getState().modelState);
  });

  it('a project file of another version of the model is measured again, one of this version or of another building is not', async () => {
    const byHand = dimension();
    editDrafts({ add: [byHand] });
    assert.equal(onAnotherVersion(), false);
    assert.equal(await measureOpenedProject(() => {}), null);
    savedElsewhere();
    assert.deepEqual((await measureOpenedProject(() => {}))?.byHand.map((v) => v.ids), [[byHand.id]]);
    assert.equal(onAnotherVersion(), false, 'it refers to this version now');
    savedElsewhere();
    useProjectStore.setState((s) => ({ views: s.views.map((v) => (v.kind === 'plan' ? { ...v, level: { ...v.level, storeyGlobalIds: ['0000000000000000000000'] } } : v)) }));
    assert.equal(onAnotherVersion(), false);
  });
});
