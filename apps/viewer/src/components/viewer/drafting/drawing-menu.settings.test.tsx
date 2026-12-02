/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #983: the keyboard settings choose what a right click does while a tool runs, and the command
 * palette offers "Repeat last tool" once a drawing is in front and a tool has run.
 */
import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@/test/render.js';
import { attachDraftingView, cancelCommand, pressEscape, startDraftCommand, useDraftingSession } from '@/drafting/session';
import { RIGHT_CLICK_KEY, setRightClickMode, useRightClickPref } from '@/drafting/right-click-pref';
import { resetProject } from '@/project/project-store';
import { RightClickSetting } from '../wall/RightClickSetting.js';
import { buildWallCommands } from '../commandPaletteCommandsWall.js';

beforeEach(() => {
  cancelCommand();
  resetProject();
  setRightClickMode('finish');
  useDraftingSession.setState({ lastToolId: null, lastToolArgs: '', selection: new Set() });
  attachDraftingView(null, 'down', () => []);
});
afterEach(() => {
  cleanup();
  cancelCommand();
  setRightClickMode('finish');
  attachDraftingView(null, 'down', () => []);
});

describe('the right click setting', () => {
  it('flips the preference, keeps it in this browser and says so', () => {
    const said: string[] = [];
    const ui = render(<RightClickSetting onChanged={(text) => said.push(text)} />);
    const select = ui.querySelector('select')!;
    assert.equal(select.value, 'finish', 'finish is the default');
    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!.call(select, 'menu');
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    assert.equal(useRightClickPref.getState().mode, 'menu');
    assert.equal(globalThis.localStorage.getItem(RIGHT_CLICK_KEY), 'menu');
    assert.deepEqual(said, ['Right click while drawing now opens the menu.']);
  });
});

describe('the palette row for Repeat last tool', () => {
  const repeatRow = () => buildWallCommands([]).find((c) => c.id === 'wall:drafting.repeat');

  it('is absent with no drawing in front or no tool run, and present after both', () => {
    assert.equal(repeatRow(), undefined, 'no drawing in front');
    attachDraftingView('view-1', 'down', () => []);
    assert.equal(repeatRow(), undefined, 'no tool run yet');
    act(() => { startDraftCommand('line'); pressEscape(); });
    assert.ok(repeatRow(), 'a drawing is in front and a Line has run');
    assert.equal(repeatRow()!.label, 'Repeat last tool');
  });

  it('starts the last tool when chosen', () => {
    attachDraftingView('view-1', 'down', () => []);
    act(() => { startDraftCommand('line'); pressEscape(); });
    assert.equal(useDraftingSession.getState().commandId, null);
    act(() => { repeatRow()!.action?.(); });
    assert.equal(useDraftingSession.getState().commandId, 'line');
  });
});
