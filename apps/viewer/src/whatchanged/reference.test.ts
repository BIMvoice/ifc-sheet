/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { editDrafts, newDraft } from '@/drafting/draft-store';
import { modelLevels } from '@/project/model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { loadedModels } from '@/project/project-sync';
import { FZK_HAUS, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { useWhatChanged } from './baseline.js';
import { measureOpenedProject, onAnotherVersion } from './measure-again.js';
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
