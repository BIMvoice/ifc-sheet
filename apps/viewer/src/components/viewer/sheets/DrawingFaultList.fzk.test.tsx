/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #994: the drafting faults in the app. The model is the real AC20-FZK-Haus with the set the Wall lays out for it, and two plain
 * texts drawn over each other on A-101's plan; the list is the real one, the check and the fix the engine's. Asked to check, the
 * list shows the fault under its sheet with its kind, its place on the paper and the two texts; a click on it names the annotation
 * to go to; "fix the safe ones" moves one of the two texts and nothing else, the fault leaves the list, and one undo puts the
 * drafts back. With two models open the check says it reads one, through the list of what is missing that every surface shows.
 */

import '@/test/setup-dom.js';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import type { FindingNav } from '@/check/go';
import { checkAppDrawings, forgetDrawnSheets } from '@/check/drawing-faults';
import type { FindingPlace } from '@/check/types';
import { undoDrafts } from '@/drafting/draft-store';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { FZK_HAUS, planModelMissing } from '@/test/discipline-plan-fixture';
import { drawTextOverText, layOutHouseSet, loadHouse } from '@/test/drawing-check-fixture';
import { cleanup, click, render, waitFor } from '@/test/render.js';
import { DrawingFaultList } from './DrawingFaultList';
import { FindingList } from './FindingList';
import { PANEL_SKIN } from './set-skin';

const WASM = new URL('../../../../../../packages/wasm/pkg/ifc-lite_bg.wasm', import.meta.url);
const skip = planModelMissing(FZK_HAUS) || (existsSync(WASM) ? false : 'the wasm bundle is not built: run `pnpm build:wasm:fetch`');

/** The engine draws every sheet of the set for a check, and again to prove a fix. */
const DRAWN_MS = 600_000;

function button(root: Element, label: RegExp): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) => label.test(b.textContent ?? ''));
  assert.ok(found, `a button ${label} (${[...root.querySelectorAll('button')].map((b) => b.textContent).join(' | ')})`);
  return found as HTMLButtonElement;
}

/**
 * Runs `act` the moment `root` first shows text matching `pattern`. A check of a small house is over in about a second, between
 * two polls of `waitFor`, so a step that must happen while it is drawing is taken from the DOM change itself: the observer's
 * callback runs before the check's next turn of the event loop.
 */
function whenShown(root: Element, pattern: RegExp, act: () => void): Promise<void> {
  return new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!pattern.test(root.textContent ?? '')) return;
      observer.disconnect();
      act();
      resolve();
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true });
  });
}

describe('the drafting faults of the sheets, in the app (#994)', { skip }, () => {
  before(async () => { await loadHouse(); });
  beforeEach(() => {
    layOutHouseSet();
    forgetDrawnSheets();
  });
  afterEach(() => cleanup());

  it('lists a fault under its sheet with its kind and place, names the annotation to go to, and fixes the safe ones as one undo step', { timeout: 3 * DRAWN_MS }, async () => {
    const { viewId, ids } = drawTextOverText();
    const drawn = useProjectStore.getState().drafts;
    const asked: FindingPlace[] = [];
    // The surface has nowhere to open here: what it is asked to open is what is read.
    const nav: FindingNav = { open: (place) => { asked.push(place); return false; } };
    const ui = render(<DrawingFaultList nav={nav} skin={PANEL_SKIN} />);
    assert.equal(ui.querySelectorAll('[data-fault-kind]').length, 0, 'nothing is checked until it is asked for');

    click(button(ui, /^Check the drawings$/));
    await waitFor(() => ui.querySelector('[data-fault-kind]') !== null || ui.querySelector('[role="alert"]') !== null, 'the check ends', DRAWN_MS);
    assert.equal(ui.querySelector('[role="alert"]'), null, ui.textContent ?? '');
    const line = ui.querySelector('[data-fault-kind="text-over-text"]');
    assert.ok(line, `the two texts are listed (${ui.textContent})`);
    const said = line.textContent ?? '';
    assert.ok(said.includes('FIRST NOTE') && said.includes('SECOND NOTE'), said);
    assert.match(said, /Text over text, \d+(\.\d+)?, \d+(\.\d+)? mm/, 'its kind and its place on the paper');
    assert.match(said, /safe fix/);
    assert.match(line.closest('div')?.querySelector('p')?.textContent ?? '', /^A-101/, 'under its sheet');

    click(line.querySelector('button') as HTMLButtonElement);
    assert.equal(asked.length, 1);
    assert.equal(asked[0].viewId, viewId, 'the view the annotation is on');
    assert.ok(asked[0].draftId !== undefined && ids.includes(asked[0].draftId), 'one of the two texts');
    assert.ok(asked[0].box, 'with the box to zoom to');
    assert.equal(asked[0].sheetId, useProjectStore.getState().sheets.find((s) => s.number === 'A-101')?.id);

    click(button(ui, /^Fix the/));
    await waitFor(() => /safe fix(es)? applied|No safe fix could be applied/.test(ui.textContent ?? '') || ui.querySelector('[role="alert"]') !== null, 'the fix ends', 2 * DRAWN_MS);
    assert.match(ui.textContent ?? '', /1 safe fix applied/);
    const fixed = useProjectStore.getState().drafts;
    const changed = fixed.filter((d, i) => d !== drawn[i]);
    assert.equal(fixed.length, drawn.length);
    assert.equal(changed.length, 1, 'one draft is changed');
    assert.ok(ids.includes(changed[0].id), 'one of the two texts');
    const was = drawn.find((d) => d.id === changed[0].id);
    assert.ok(was?.shape.type === 'text' && changed[0].shape.type === 'text');
    assert.notDeepEqual(changed[0].shape.p, was.shape.p, 'it is moved');
    assert.deepEqual({ ...changed[0].shape, p: was.shape.p }, was.shape, 'and nothing else of it is changed');
    assert.equal(ui.querySelector('[data-fault-kind="text-over-text"]'), null, 'the fault has left the list');

    assert.equal(undoDrafts(), true);
    assert.equal(useProjectStore.getState().drafts, drawn, 'one undo puts the drafts back');
    assert.equal(undoDrafts(), false, 'the fix was one step');
  });

  it('says it is checking, with Cancel, and Cancel stops the check with nothing listed', { timeout: DRAWN_MS }, async () => {
    drawTextOverText();
    const drawn = useProjectStore.getState().drafts;
    const ui = render(<DrawingFaultList nav={{ open: () => false }} skin={PANEL_SKIN} />);
    // Cancel is pressed as soon as the list says which view it draws.
    const cancelled = whenShown(ui, /Checking… drawing view \d+ of \d+/, () => click(button(ui, /^Cancel$/)));
    click(button(ui, /^Check the drawings$/));
    const status = () => ui.querySelector('output'); // an <output> is the page's status role
    assert.match(status()?.textContent ?? '', /^Checking…/, 'it says so before the first view is drawn');
    assert.equal(button(ui, /^Check the drawings$/).disabled, true);
    await cancelled;
    await waitFor(() => /The check was stopped/.test(ui.textContent ?? ''), 'the check stops', DRAWN_MS);
    assert.equal(ui.querySelectorAll('[data-fault-kind]').length, 0);
    assert.equal(ui.querySelector('[role="alert"]'), null, 'stopping is not a failure');
    assert.equal(button(ui, /^Check the drawings$/).disabled, false, 'it can be asked again');
    assert.equal(useProjectStore.getState().drafts, drawn);
  });

  it('a check still drawing when the list goes away is stopped, and what it drew is not kept', { timeout: 2 * DRAWN_MS }, async () => {
    drawTextOverText();
    const ui = render(<DrawingFaultList nav={{ open: () => false }} skin={PANEL_SKIN} />);
    // The list goes away as soon as it says it is drawing a view.
    const gone = whenShown(ui, /drawing view/, () => cleanup());
    click(button(ui, /^Check the drawings$/));
    await gone;
    // Asked for again by nobody's list: every view is drawn again, so nothing of the stopped check was kept.
    const views: number[] = [];
    const again = await checkAppDrawings({ onProgress: (at) => { if (at.phase === 'views') views.push(at.done); } });
    assert.ok(!('refused' in again), JSON.stringify(again));
    assert.ok(views.length > 1 && views[0] === 0, 'the set is drawn from its first view');
  });

  it('says it reads one model when several are open, in the list every surface shows', async () => {
    drawTextOverText();
    const one = useViewerStore.getState().models;
    const [first] = [...one.values()];
    useViewerStore.setState({ models: new Map([...one, ['n', { ...first, id: 'n', idOffset: 1_000_000 }]]) });
    try {
      const drawn = useProjectStore.getState().drafts;
      const ui = render(<FindingList nav={{ open: () => false }} skin={PANEL_SKIN} />);
      click(button(ui, /^Check the drawings$/));
      await waitFor(() => ui.querySelector('[role="alert"]') !== null, 'the check answers');
      assert.match(ui.querySelector('[role="alert"]')?.textContent ?? '', /reads one model/);
      assert.equal(ui.querySelectorAll('[data-fault-kind]').length, 0);
      assert.equal(useProjectStore.getState().drafts, drawn);
    } finally {
      useViewerStore.setState({ models: one });
    }
  });
});
