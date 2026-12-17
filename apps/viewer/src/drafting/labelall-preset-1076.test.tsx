/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1076: LABELALL with a label preset on the drawing in front places its labels through the engine's `runLabelPreset`, the
 * one `ifcsheet build --label-preset` runs: a preset whose condition has a wildcard (`IfcS*`) labels both signs of
 * `signs-with-pset.ifc`, a second run adds none, and one that matches nothing labels nothing.
 */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { parseStep, seedModel } from '@/test/properties-panel-harness.js';
import { cancelCommand, runningCommand, setViewElementsProvider, submitCommandLine, useDraftingSession } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { MODEL_TAB_ID, useDocumentTabs } from '@/project/document-tabs';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import type { ProjectSheet, ProjectView } from '@/project/types';
import type { AnnotationType } from '@/catalogue/types';
import { AnnotationTypesTab } from '@/components/viewer/drafting/standards/AnnotationTypesTab.js';
import { SteppedSheet } from '@/components/viewer/wall/SteppedSheet.js';

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const SIGN_TYPE: AnnotationType = { id: 'at-sign', name: 'Sign code', tool: 'label', label: { template: '{Tag}', missing: 'question' } };
/** The two IfcSign of the fixture (#120, #121) as the plan draws them: a point to label each at and its outline. */
const SIGNS = [120, 121].map((renderId, i) => ({ renderId, anchor: { x: 2 + i * 4, y: 3 }, ring: [{ x: 1.9 + i * 4, y: 2.9 }, { x: 2.1 + i * 4, y: 2.9 }, { x: 2.1 + i * 4, y: 3.1 }, { x: 1.9 + i * 4, y: 3.1 }] }));
let guids: string[] = [];
let plan: ProjectView;
let sheet: ProjectSheet;

beforeEach(async () => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  const store = await parseStep(readFileSync(resolve(process.cwd(), 'src/test/__fixtures__/signs-with-pset.ifc')));
  seedModel('signs', 0, store, 120);
  guids = [store.entities.getGlobalId(120), store.entities.getGlobalId(121)];
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  useProjectStore.setState({ annotationTypes: [SIGN_TYPE] });
  // IfcSheet's face is the Wall: no drawing tab is in front.
  useDocumentTabs.setState({ openIds: [], activeId: MODEL_TAB_ID });
  const found = useProjectStore.getState().views.find((v) => v.kind === 'plan');
  const on = useProjectStore.getState().sheets.find((s) => (s.viewports ?? []).some((vp) => vp.viewId === found?.id));
  assert.ok(found && on, 'the drawing set hangs a plan on a sheet');
  plan = found;
  sheet = on;
});
afterEach(() => {
  act(() => cancelCommand());
  cleanup();
  setViewElementsProvider(null);
});

const button = (ui: HTMLElement, label: string) => [...ui.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
const labels = () => useProjectStore.getState().drafts.filter((d) => d.viewId === plan.id && d.params.atype === SIGN_TYPE.id);

function mount(focus: string | null): HTMLElement {
  return render(
    <>
      <SteppedSheet sheet={sheet} extent={HOUSE} proposals={[]} initialFocus={focus} onBack={() => {}} onStep={() => {}} />
      <AnnotationTypesTab />
    </>,
  );
}

describe('LABELALL with a label preset (#1076)', () => {
  const run = (ui: HTMLElement, preset: string) => {
    setViewElementsProvider(() => SIGNS);
    const labelAll = button(ui, 'Label all');
    assert.ok(labelAll, 'a label type offers Label all');
    act(() => click(labelAll));
    assert.equal(useDraftingSession.getState().commandId, 'labelall', 'LABELALL runs on the drawing');
    act(() => submitCommandLine(preset, null));
  };

  it('a preset with a wildcard labels every sign once, and a second run adds none', () => {
    useProjectStore.setState({ labelPresets: [{ id: 'lp', name: 'Signs', groups: [{ labelType: 'Sign code', filters: [{ by: 'class', value: 'IfcS*' }] }] }] });
    const ui = mount(plan.id);
    run(ui, 'Signs');
    assert.deepEqual(labels().map((d) => String(d.params.labelOf)).sort(), [...guids].sort(), 'one label of the type on each sign');
    assert.equal(runningCommand(), null, 'and it is done');
    run(ui, 'signs');
    assert.equal(labels().length, 2, 'the second run labels nothing twice');
  });

  it('a preset whose condition matches nothing labels nothing', () => {
    useProjectStore.setState({ labelPresets: [{ id: 'lp', name: 'Walls', groups: [{ labelType: 'Sign code', filters: [{ by: 'class', value: 'IfcW*' }] }] }] });
    const ui = mount(plan.id);
    run(ui, 'Walls');
    assert.equal(labels().length, 0);
  });
});
