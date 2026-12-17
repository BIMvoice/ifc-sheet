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
import { attachDraftingView, cancelCommand, clickDrawing, runningCommand, useDraftingSession } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import { SteppedSheet } from './SteppedSheet.js';

/**
 * Cancel beside Done under a running tool (docs/contributing/ux-principles.md, "No modes you can get stuck in"; the
 * Wall audit of 2026-12-17). Done keeps what is drawn, as Enter does; Cancel drops what the tool has not made yet, as
 * Esc does. Before, Esc was the only way to drop it, and the right-click menu's Cancel goes when right-click finishes.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  useDraftingSession.setState({ ortho: false, orthoHeld: false });
});
afterEach(() => {
  act(() => cancelCommand());
  cleanup();
});

const named = (ui: HTMLElement, label: string) => [...ui.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
/** The prompt's own buttons, under the drawing (the tool card has a Done of its own). */
const promptButton = (ui: HTMLElement, label: string) =>
  [...ui.querySelectorAll('[data-tool-prompt] button')].find((b) => b.textContent?.trim() === label);

function mountOnPlan(): HTMLElement {
  const sheet = useProjectStore.getState().sheets[1];
  const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
  const ui = render(<SteppedSheet sheet={sheet} extent={HOUSE} proposals={[]} initialFocus={plan.id} onBack={() => {}} onStep={() => {}} />);
  act(() => { attachDraftingView(plan.id, 'down', () => []); });
  return ui;
}

describe('Cancel beside Done under a running tool', () => {
  it('shows only while a tool runs, next to Done', () => {
    const ui = mountOnPlan();
    assert.equal(promptButton(ui, 'Cancel'), undefined, 'idle: no Cancel');
    act(() => click(named(ui, 'Polyline')!));
    assert.ok(promptButton(ui, 'Done'));
    assert.ok(promptButton(ui, 'Cancel'));
    act(() => click(promptButton(ui, 'Cancel')!));
    assert.equal(runningCommand(), null);
    assert.equal(promptButton(ui, 'Cancel'), undefined);
  });

  it('drops a polyline not yet finished, where Done keeps it', () => {
    const ui = mountOnPlan();
    const before = useProjectStore.getState().drafts.length;
    const draw = () => { for (const p of [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }]) clickDrawing(p, 0.05, false); };
    act(() => click(named(ui, 'Polyline')!));
    act(draw);
    act(() => click(promptButton(ui, 'Cancel')!));
    assert.equal(runningCommand(), null);
    assert.equal(useProjectStore.getState().drafts.length, before, 'Cancel keeps nothing');
    act(() => click(named(ui, 'Polyline')!));
    act(draw);
    act(() => click(promptButton(ui, 'Done')!));
    assert.equal(useProjectStore.getState().drafts.length, before + 1, 'Done keeps the polyline');
  });
});
