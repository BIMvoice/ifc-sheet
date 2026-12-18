/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * AXIS with AutoCAD mode off (the Wall audit of 2026-12-17): its options could only be typed, and there is no field to type them
 * in. They are buttons now, the one in effect pressed; Label… and Bubble size… open the command line for the one line they want.
 */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { useAutocadMode } from '@/lib/commands/autocad-mode';
import { attachDraftingView, cancelCommand, clickDrawing, startDraftCommand, submitCommandLine, visibleEntities } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import type { AxisShape } from '@/drafting/types';
import { SteppedSheet } from './SteppedSheet.js';

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
let planId = '';

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  useAutocadMode.setState({ on: false });
});
afterEach(() => {
  act(() => cancelCommand());
  cleanup();
});

function mountOnPlan(): HTMLElement {
  const sheet = useProjectStore.getState().sheets[1];
  const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
  planId = plan.id;
  const ui = render(<SteppedSheet sheet={sheet} extent={HOUSE} proposals={[]} initialFocus={plan.id} onBack={() => {}} onStep={() => {}} />);
  act(() => { attachDraftingView(plan.id, 'down', () => []); });
  return ui;
}

const button = (ui: HTMLElement, label: string) => [...ui.querySelectorAll<HTMLButtonElement>('[data-tool-prompt] button')].find((b) => b.textContent?.trim() === label);
const axes = () => visibleEntities(planId).flatMap((e) => (e.shape.type === 'axis' ? [e.shape as AxisShape] : []));

describe('AXIS with AutoCAD mode off', () => {
  it('offers its options as buttons, the ones in effect pressed, and draws with what was clicked', () => {
    const ui = mountOnPlan();
    act(() => { startDraftCommand('axis'); });
    for (const label of ['Label…', 'Bubble size…', 'Circle', 'Square', 'Both ends', 'Start', 'End', 'No bubble', 'Dash-dot', 'Dashed', 'Dotted', 'Continuous']) {
      assert.ok(button(ui, label), `a button for ${label}`);
    }
    act(() => click(button(ui, 'Square')!));
    act(() => click(button(ui, 'Dashed')!));
    act(() => click(button(ui, 'Start')!));
    assert.equal(button(ui, 'Square')!.getAttribute('aria-pressed'), 'true');
    assert.equal(button(ui, 'Circle')!.getAttribute('aria-pressed'), 'false');
    act(() => { clickDrawing({ x: 0, y: 0 }, 0.01, false); });
    act(() => { clickDrawing({ x: 0, y: 5 }, 0.01, false); });
    const [axis] = axes();
    assert.ok(axis, 'an axis is drawn');
    assert.equal(axis.bubble, 'square');
    assert.equal(axis.lineType, 'dashed');
    assert.equal(axis.ends, 'start');
  });

  it('opens the command line for the label, and takes the typed one', () => {
    const ui = mountOnPlan();
    act(() => { startDraftCommand('axis'); });
    assert.equal(ui.querySelector('textarea'), null, 'no command line while the options are buttons');
    act(() => click(button(ui, 'Label…')!));
    assert.ok(ui.querySelector('textarea'), 'the command line shows for the label');
    assert.equal(ui.querySelector('[data-tool-prompt]'), null);
    act(() => { submitCommandLine('G', null); });
    assert.ok(button(ui, 'Label…'), 'back to the buttons once it is typed');
    act(() => { clickDrawing({ x: 0, y: 0 }, 0.01, false); });
    act(() => { clickDrawing({ x: 6, y: 0 }, 0.01, false); });
    assert.equal(axes()[0]?.label, 'G');
  });
});
