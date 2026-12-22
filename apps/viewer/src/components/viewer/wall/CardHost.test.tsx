/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The card at the side of a sheet can be put away. It floats over the right of the sheet or the drawing, and a
 * tool's card covered up to 40% of the drawing at 1024 px: a point under it could not be clicked. The tests drive
 * the real sheet: the button beside the card hides it, the button left in its place brings it back, and hiding
 * one card (a tool's) does not hide the next (the sheet's own).
 */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { cancelCommand, runningCommand, useDraftingSession } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resolveEnglish as t } from '@/i18n/registry';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import { showEveryCard } from './CardHost.js';
import { SteppedSheet } from './SteppedSheet.js';

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  showEveryCard();
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  useDraftingSession.setState({ lastCommandId: null, lastToolId: null, lastToolArgs: '' });
});
afterEach(() => {
  act(() => cancelCommand());
  cleanup();
  showEveryCard();
});

const mount = () => render(<SteppedSheet sheet={useProjectStore.getState().sheets[1]} extent={HOUSE} proposals={[]} initialFocus={null} onBack={() => {}} onStep={() => {}} />);
const host = (ui: HTMLElement) => ui.querySelector<HTMLElement>('[data-wall-card-host]')!;
const shown = (ui: HTMLElement) => host(ui).style.display !== 'none';
const fold = (ui: HTMLElement) => ui.querySelector<HTMLButtonElement>('button[data-card-fold]')!;
const named = (ui: HTMLElement, label: string) => [...ui.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(label));

describe('the card at the side of a sheet', () => {
  it('is put away by the button beside it and brought back by the one left in its place', () => {
    const ui = mount();
    assert.ok(host(ui).querySelector('aside'), 'a card is up');
    assert.equal(shown(ui), true);
    assert.equal(fold(ui).getAttribute('aria-label'), t('cardFold.hide'));
    assert.equal(fold(ui).getAttribute('aria-expanded'), 'true');

    act(() => click(fold(ui)));
    assert.equal(shown(ui), false, 'the card no longer covers the sheet');
    assert.ok(host(ui).querySelector('aside'), 'it stays mounted, so a field half typed keeps its text');
    assert.equal(fold(ui).textContent?.trim(), t('cardFold.show'), 'the button says how to get it back');
    assert.equal(fold(ui).getAttribute('aria-expanded'), 'false');

    act(() => click(fold(ui)));
    assert.equal(shown(ui), true);
  });

  it('hides a tool\'s card for that tool only, and remembers it for that tool', () => {
    const ui = mount();
    const line = () => named(ui, t('wall.draw.line'))!;
    act(() => click(line()));
    assert.ok(runningCommand(), 'the Line runs');
    assert.ok(named(ui, t('wall.tool.done')), 'its card is up');
    act(() => click(fold(ui)));
    assert.equal(shown(ui), false, 'the Line card is out of the way of the drawing');
    assert.ok(runningCommand(), 'and the Line still runs');

    // With its card away the tool is let go from the rail, as a second press on its button does.
    act(() => click(line()));
    assert.equal(runningCommand(), null);
    assert.equal(shown(ui), true, 'the sheet\'s own card is not hidden with the tool\'s');
    assert.equal(fold(ui).getAttribute('aria-expanded'), 'true');

    act(() => click(line()));
    assert.ok(runningCommand(), 'the Line runs again');
    assert.equal(shown(ui), false, 'its card is still put away');
    assert.equal(fold(ui).textContent?.trim(), t('cardFold.show'));
  });
});
