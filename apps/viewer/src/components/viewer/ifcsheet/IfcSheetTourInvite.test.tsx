/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { cleanup, click, render } from '@/test/render.js';
import { useViewerStore } from '@/store';
import { resetProject } from '@/project/project-store';
import { abortTour } from '@/lib/tours/controller';
import { resetTourState, useTourStore } from '@/lib/tours/tour-store';
import { TourHost } from '@/components/tours/TourHost.js';
import { IfcSheetShell } from './IfcSheetShell.js';

/**
 * The tour is offered, never forced: PostHog (3 to 6 Dec 2026) showed 30 starts,
 * 2 completions, 9 closed on the first step and 5 aborted by a phone's layout flip.
 */

const initial = useViewerStore.getState();
const STORAGE_KEY = 'ifc-lite:tours:v1';
const button = (label: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label || b.getAttribute('aria-label') === label);
const START = 'Take the tour (1 min)';

function Wall() {
  return <><IfcSheetShell /><TourHost /></>;
}

beforeEach(() => {
  window.localStorage.clear();
  resetProject();
});
afterEach(() => {
  act(() => { abortTour('close'); });
  cleanup();
  resetTourState();
  useViewerStore.setState(initial);
  window.localStorage.clear();
});

describe('IfcSheet tour invite', () => {
  it('first run: the tour does not start by itself, the invite is shown, and clicking it starts the tour', async () => {
    render(<Wall />);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    assert.notEqual(useTourStore.getState().status, 'running', 'nothing started by itself');
    const start = button(START);
    assert.ok(start, 'the invite is on the Wall');
    click(start);
    assert.equal(useTourStore.getState().status, 'running');
    assert.equal(useTourStore.getState().tourId, 'ifcsheet');
  });

  it('on a phone there is no invite and no tour', async () => {
    act(() => { useViewerStore.setState({ isMobile: true }); });
    render(<Wall />);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    assert.equal(button(START), undefined);
    assert.notEqual(useTourStore.getState().status, 'running');
  });

  it('dismissing the invite hides it for good, and the header help button still opens the tour', async () => {
    render(<Wall />);
    const x = button('No thanks, hide the tour invite');
    assert.ok(x);
    click(x);
    assert.equal(button(START), undefined);
    assert.ok(window.localStorage.getItem(STORAGE_KEY)?.includes('ifcsheet-tour'), 'remembered');
    cleanup();
    render(<Wall />);
    assert.equal(button(START), undefined, 'not shown on the next run');
    const help = button('Show the tour');
    assert.ok(help);
    click(help);
    assert.equal(useTourStore.getState().status, 'running');
  });
});
