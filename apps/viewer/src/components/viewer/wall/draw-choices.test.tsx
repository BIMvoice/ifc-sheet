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
import { useAutocadMode } from '@/lib/commands/autocad-mode';
import { attachDraftingView, cancelCommand, clickDrawing, setDraftSelection, startDraftCommand, visibleEntities } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import { SteppedSheet } from './SteppedSheet.js';

/**
 * MIRROR's "erase source" and LINE's "close" with AutoCAD mode off (the Wall audit of 2026-12-17): both were typed letters
 * only (E, C), and with the mode off there is no field to type them in. They are buttons in plain words now.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
let planId = '';
let before = new Set<string>();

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
  before = new Set(visibleEntities(plan.id).map((e) => e.id));
  return ui;
}

const button = (ui: HTMLElement, label: string) => [...ui.querySelectorAll<HTMLButtonElement>('[data-tool-prompt] button')].find((b) => b.textContent?.trim() === label);
/** The lines this test drew: the starting set's own annotations are left out. */
const lines = () => visibleEntities(planId).filter((e) => e.shape.type === 'line' && !before.has(e.id));

function drawOpenTriangle(ui: HTMLElement): void {
  act(() => { startDraftCommand('line'); });
  for (const p of [{ x: 0, y: 0 }, { x: 4, y: 0 }]) act(() => { clickDrawing(p, 0.01, false); });
  assert.equal(button(ui, 'Close'), undefined, 'two points: nothing to close yet');
  act(() => { clickDrawing({ x: 4, y: 3 }, 0.01, false); });
}

describe('LINE and MIRROR options, clicked with AutoCAD mode off', () => {
  it('LINE offers Close once there are three points, and Close joins the last point to the first', () => {
    const ui = mountOnPlan();
    drawOpenTriangle(ui);
    assert.ok(button(ui, 'Close'), 'Close is offered');
    assert.match(ui.querySelector('[data-tool-prompt] output')?.textContent ?? '', /^Click the next point/);
    act(() => click(button(ui, 'Close')!));
    assert.equal(lines().length, 3, 'two drawn lines and the closing one');
    assert.ok(lines().some((e) => e.shape.type === 'line' && e.shape.b.x === 0 && e.shape.b.y === 0), 'the closing line ends at the first point');
  });

  it('MIRROR offers "Erase the original": pressed, the mirror replaces the lines instead of adding to them', () => {
    const ui = mountOnPlan();
    drawOpenTriangle(ui);
    act(() => click(button(ui, 'Close')!));
    act(() => { setDraftSelection(new Set(lines().map((e) => e.id))); });
    act(() => { startDraftCommand('mirror'); });
    const erase = button(ui, 'Erase the original');
    assert.ok(erase, 'the choice is in plain words, not the typed E');
    assert.equal(erase.getAttribute('aria-pressed'), 'false');
    act(() => click(erase));
    assert.equal(button(ui, 'Erase the original')!.getAttribute('aria-pressed'), 'true');
    for (const p of [{ x: 10, y: 0 }, { x: 10, y: 5 }]) act(() => { clickDrawing(p, 0.01, false); });
    assert.equal(lines().length, 3, 'mirrored in place: no copy is left behind');
    assert.ok(lines().every((e) => e.shape.type === 'line' && e.shape.a.x >= 16 - 1e-9), 'the lines now stand mirrored about x = 10');
  });
});
