/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render, type } from '@/test/render.js';
import { useAutocadMode } from '@/lib/commands/autocad-mode';
import { attachDraftingView, cancelCommand, runningCommand, startDraftCommand, submitCommandLine } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import type { ModelLinePick } from '@/drafting/commands/types';
import { SteppedSheet } from './SteppedSheet.js';

/**
 * LINESTYLE with AutoCAD mode off (the Wall audit of 2026-12-17): its pen was typed words only ("heavy", "dashed"), and with
 * the mode off there is no field to type them in, so the tool could start and never be answered. The words are buttons now.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const wall: ModelLinePick = { globalId: '2O2Fr$t4X7Zf8NOew3FNr2', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } };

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

function startOnPlan(): HTMLElement {
  const sheet = useProjectStore.getState().sheets[1];
  const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
  planId = plan.id;
  const ui = render(<SteppedSheet sheet={sheet} extent={HOUSE} proposals={[]} initialFocus={plan.id} onBack={() => {}} onStep={() => {}} />);
  act(() => { attachDraftingView(plan.id, 'down', () => []); });
  act(() => { startDraftCommand('linestyle'); });
  return ui;
}

const choice = (ui: HTMLElement, word: string) => [...ui.querySelectorAll<HTMLButtonElement>('[data-tool-prompt] button')].find((b) => b.textContent?.trim() === word);
const lineStyles = () => useProjectStore.getState().views.find((v) => v.id === planId)?.graphics?.lineStyles;

describe('LINESTYLE\'s pen, clicked with AutoCAD mode off', () => {
  it('offers every weight, line type and RESET as a button, and says to choose, not to type', () => {
    const ui = startOnPlan();
    for (const word of ['heavy', 'medium', 'light', 'hairline', 'solid', 'dashed', 'hidden', 'centre', 'RESET']) assert.ok(choice(ui, word), `${word} is offered`);
    const prompt = ui.querySelector('[data-tool-prompt] output')?.textContent ?? '';
    assert.match(prompt, /^Choose a weight/);
  });

  it('a clicked weight and line type are the pen a picked line takes, and show pressed', () => {
    const ui = startOnPlan();
    act(() => click(choice(ui, 'heavy')!));
    act(() => click(choice(ui, 'centre')!));
    assert.equal(choice(ui, 'heavy')!.getAttribute('aria-pressed'), 'true');
    assert.equal(choice(ui, 'centre')!.getAttribute('aria-pressed'), 'true');
    assert.equal(choice(ui, 'light')!.getAttribute('aria-pressed'), 'false');
    act(() => { runningCommand()!.onPickModelLine!(wall, wall.a); });
    const set = Object.values(lineStyles() ?? {});
    assert.equal(set.length, 1, 'the picked line is restyled');
    assert.deepEqual({ weight: set[0].weight, type: set[0].type }, { weight: 'heavy', type: 'centre' });
  });

  it('a colour from the colour field is the pen\'s colour, as a typed #rrggbb would be, and shows chosen', () => {
    const ui = startOnPlan();
    const field = ui.querySelector<HTMLInputElement>('[data-tool-prompt] input[type="color"]');
    assert.ok(field, 'a colour field is offered: with AutoCAD mode off a colour could not be typed');
    act(() => type(field, '#cc0000'));
    assert.equal(ui.querySelector<HTMLInputElement>('[data-tool-prompt] input[type="color"]')!.value, '#cc0000', 'the field shows the colour in effect');
    act(() => { runningCommand()!.onPickModelLine!(wall, wall.a); });
    const set = Object.values(lineStyles() ?? {});
    assert.equal(set.length, 1);
    assert.equal(set[0].color, '#cc0000');
  });

  it('a colour typed on the command line reaches the pen: #rrggbb was refused as a coordinate before', () => {
    startOnPlan();
    act(() => submitCommandLine('#00AA00', null));
    act(() => { runningCommand()!.onPickModelLine!(wall, wall.a); });
    assert.equal(Object.values(lineStyles() ?? {})[0]?.color, '#00aa00');
  });

  it('RESET, clicked, shows pressed and the pen is let go', () => {
    const ui = startOnPlan();
    act(() => click(choice(ui, 'heavy')!));
    act(() => click(choice(ui, 'RESET')!));
    assert.equal(choice(ui, 'RESET')!.getAttribute('aria-pressed'), 'true');
    assert.equal(choice(ui, 'heavy')!.getAttribute('aria-pressed'), 'false');
    assert.match(ui.querySelector('[data-tool-prompt] output')?.textContent ?? '', /their own pen back/);
  });
});
