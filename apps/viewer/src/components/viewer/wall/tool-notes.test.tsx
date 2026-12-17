/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { Toaster } from '@/components/ui/toast';
import { useAutocadMode } from '@/lib/commands/autocad-mode';
import { attachDraftingView, cancelCommand, startDraftCommand, useDraftingSession } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import { SteppedSheet } from './SteppedSheet.js';

/**
 * What a command says shows with AutoCAD mode off (the Wall audit of 2026-12-17; UX principles, "Instant feedback").
 * It went only to the AutoCAD command line, so with the mode off a refusal or a count was shown nowhere: CEILTAG on a
 * floor plan did nothing visible.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const CEILING_ONLY = 'CEILTAG works on a reflected ceiling plan.';

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  useDraftingSession.setState({ history: [] });
  useAutocadMode.setState({ on: false });
});
afterEach(() => {
  act(() => cancelCommand());
  useAutocadMode.setState({ on: false });
  cleanup();
});

function mountOnPlan(): HTMLElement {
  const sheet = useProjectStore.getState().sheets[1];
  const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
  const ui = render(<><SteppedSheet sheet={sheet} extent={HOUSE} proposals={[]} initialFocus={plan.id} onBack={() => {}} onStep={() => {}} /><Toaster /></>);
  act(() => { attachDraftingView(plan.id, 'down', () => []); });
  return ui;
}

const text = () => document.body.textContent ?? '';

describe('what a drafting command says, with AutoCAD mode off', () => {
  it('leaves it to the command line with AutoCAD mode on: the line shows there, and no toast repeats it', () => {
    useAutocadMode.setState({ on: true });
    mountOnPlan();
    act(() => { startDraftCommand('ceiltag'); });
    assert.equal(text().split(CEILING_ONLY).length - 1, 1, 'once, in the command line');
  });

  it('shows once as a toast: CEILTAG on a floor plan says it needs a reflected ceiling plan', () => {
    mountOnPlan();
    assert.ok(!text().includes(CEILING_ONLY));
    act(() => { startDraftCommand('ceiltag'); });
    assert.equal(text().split(CEILING_ONLY).length - 1, 1, 'shown, and once');
  });

  it("shows nothing as a tool starts: its name, which the history echoes, is no news", () => {
    mountOnPlan();
    act(() => { startDraftCommand('levelalign'); });
    assert.ok(!text().includes('LEVELALIGN'), 'no toast naming the command');
  });

  it('shows nothing for a cancel: the tool ending is the answer', () => {
    const ui = mountOnPlan();
    act(() => click([...ui.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Polyline')!));
    act(() => click([...ui.querySelectorAll('[data-tool-prompt] button')].find((b) => b.textContent?.trim() === 'Cancel')!));
    assert.ok(!text().includes('Cancel*'), 'no "*Cancelled*" toast');
  });
});
