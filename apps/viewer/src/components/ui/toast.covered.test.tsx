/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Notifications under IfcSheet's face (#963). The engine's layout is `inert`
 * while the face covers the viewport and the Toaster is mounted in it, so a toast
 * was painted but dead: its cross did nothing and a click on it reached the
 * drawing under it. Measured in the running app at 1366 and 1920 wide: the
 * element at the cross was the drawing canvas or the tool card, and a click left
 * the toast in place. Under the face the stack must sit outside the inert tree.
 */

import '@/test/setup-dom.js';

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { createPortal } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { Toaster, toast } from './toast';
import { CoveredEngine } from '@/components/viewer/ifcsheet/CoveredEngine';
import { coverViewport } from '@/components/viewer/viewport-cover';
import { attachDraftingView, cancelCommand, startDraftCommand, useDraftingSession } from '@/drafting/session';

let host: HTMLDivElement;
let root: Root;
let uncover: () => void;
let canvasDowns: number;

const crosses = (): HTMLButtonElement[] => [...document.body.querySelectorAll<HTMLButtonElement>('button[aria-label="Dismiss notification"]')];
const shown = (): string[] => crosses().map((c) => c.parentElement?.textContent ?? '');
/** A browser does not deliver a click to an element under an inert ancestor: it lands on what is beneath, here the drawing canvas (measured at 1920 wide: `elementFromPoint` at the cross was the canvas). */
function clickLikeABrowser(el: HTMLElement): void {
  if (el.closest('[inert]')) document.querySelector('canvas')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  else el.click();
}
const toolState =(): string => {
  const s = useDraftingSession.getState();
  return JSON.stringify({ prompt: s.prompt, command: s.commandId, history: s.history });
};

describe('Toaster under the IfcSheet face (#963)', () => {
  beforeEach(() => {
    canvasDowns = 0;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    uncover = coverViewport();
    // The engine's tree with the Toaster in it, as ViewportContainer mounts it, beside the drawing canvas the face shows.
    act(() => root.render(
      <>
        <CoveredEngine><div className="relative"><Toaster variant="absolute" portal={createPortal} /></div></CoveredEngine>
        <canvas onPointerDown={() => { canvasDowns++; }} />
      </>,
    ));
  });

  afterEach(() => {
    for (const cross of crosses()) act(() => cross.click());
    cancelCommand();
    act(() => root.unmount());
    uncover();
    host.remove();
  });

  it('puts the stack outside the inert engine tree, so a cross and an action can be clicked', () => {
    act(() => toast.success('Model reloaded', { label: 'Show', onClick: () => {} }));
    act(() => toast.error('Something failed'));
    assert.equal(crosses().length, 2);
    assert.ok(document.querySelector('[data-engine-root][inert]'), 'the engine tree is inert while the face covers the viewport');
    for (const cross of crosses()) assert.ok(cross.closest('[inert]') === null, 'a toast under an inert ancestor cannot be clicked');
  });

  it('closes with one click while a tool runs, and the click places no point', () => {
    attachDraftingView('view-1', 'down', () => []);
    assert.ok(startDraftCommand('dimaligned'), 'the dimension tool runs');
    assert.equal(useDraftingSession.getState().commandId, 'dimaligned');
    const before = toolState();
    act(() => toast.success('Model reloaded', { label: 'Show', onClick: () => {} }));
    assert.equal(crosses().length, 1);
    act(() => clickLikeABrowser(crosses()[0]!));
    assert.equal(crosses().length, 0, 'the toast is gone after one click');
    assert.equal(canvasDowns, 0, 'the click did not reach the drawing');
    assert.equal(toolState(), before, 'the tool is where it was: no point was placed');
  });

  it('leaves by itself: information after 3 s, one with an action after 10 s, an error never', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    act(() => toast.info('Nothing to label'));
    act(() => toast.success('Model reloaded', { label: 'Show', onClick: () => {} }));
    act(() => toast.error('Something failed'));
    act(() => t.mock.timers.tick(3_001));
    assert.equal(shown().length, 2, 'the information left, the action and the error are still there');
    act(() => t.mock.timers.tick(7_000));
    assert.equal(shown().length, 1);
    assert.match(shown()[0]!, /Something failed/);
  });
});
