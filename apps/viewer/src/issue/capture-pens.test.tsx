/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An issue never prints a sheet whose pens are still coming from the pens worker (`components/viewer/sheets/pens-ahead.ts`):
 * it waits for the viewport's mark to clear before it reads the paper, a worker that never answers leaves the same sheet
 * (merged on the page), and a Cancel during the wait stops the issue with nothing drawn.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { heavyDrawing, heldWorker, type HeldWorker } from '@/test/pens-worker-fixture.js';
import { mergesOffThread, setPensWorkerForTests } from '@/components/viewer/sheets/pens-ahead';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { en } from '@/i18n/en';
import ro from '@/i18n/locales/ro';
import { captureSheets, failureLine } from './capture.js';

const sheet = (viewId: string): ProjectSheet =>
  ({ id: 's1', number: 'A-201', name: 'Elevations', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [{ id: 'p-s1', viewId, x: 100, y: 100, scale: 100, width: 150, height: 60, center: null }] }) as unknown as ProjectSheet;

let viewId = '';
let restore: (() => void) | null = null;

/** The project with one sheet of one heavy view, its drawing made anew (the merge and the pens are kept per drawing). */
function project(): ProjectSheet {
  resetProject();
  viewId = addProjectView({ kind: 'plan', name: 'Ground floor', level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never);
  useViewDrawings.setState({ byView: { [viewId]: { ...EMPTY_VIEW_DRAWING, drawing: heavyDrawing(), status: 'ready' } } });
  const s = sheet(viewId);
  useProjectStore.setState({ name: 'House', sheets: [s] });
  return s;
}

beforeEach(() => { restore = null; });
afterEach(() => {
  restore?.();
  resetProject();
  useViewDrawings.setState({ byView: {} });
});

/** The line pens of an issued sheet's SVG: layer, colour, width and path. */
const linePens = (svg: string | undefined) => [...new DOMParser().parseFromString(svg ?? '<svg/>', 'image/svg+xml').querySelectorAll('path[data-dxf-layer="CUT"], path[data-dxf-layer="SEEN"]')]
  .map((p) => [p.getAttribute('data-dxf-layer'), p.getAttribute('stroke'), p.getAttribute('stroke-width'), p.getAttribute('d')]);

/** The pens of the sheet as an issue draws it where no worker runs: its lines merged on the page, as before the pens worker. */
async function onThePage(): Promise<ReturnType<typeof linePens>> {
  const back = setPensWorkerForTests(null);
  try {
    const out = await captureSheets([project()]);
    assert.deepEqual(out.failed, []);
    const pens = linePens(out.svgs.get('s1'));
    assert.ok(pens.length >= 2 && pens.every((p) => (p[3] ?? '').length > 0), 'the sheet has its cut and seen pens');
    return pens;
  } finally {
    back();
  }
}

function install(timeoutMs: number): HeldWorker {
  const held = heldWorker();
  restore = setPensWorkerForTests(() => held.worker, { timeoutMs });
  return held;
}

describe('an issue of a sheet whose view is merged in the pens worker', () => {
  it('waits for the pens: the sheet it reads is the one the merge on the page gives', async () => {
    const expected = await onThePage();
    const held = install(60_000);
    const s = project();
    const running = captureSheets([s]);
    // The worker answers only after the paper is up and marked: an issue that read it then would print no lines.
    const deadline = Date.now() + 20_000;
    while (held.posts.length === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
    assert.equal(held.posts.length, 1, 'the view was heavy enough to go to the worker');
    await new Promise((r) => setTimeout(r, 1200));
    held.answer(0);
    const out = await running;
    assert.deepEqual(out.failed, []);
    assert.deepEqual(linePens(out.svgs.get('s1')), expected);
  });

  it('with a worker that never answers, issues the same sheet once the worker is given up on', async () => {
    const expected = await onThePage();
    const held = install(300);
    const out = await captureSheets([project()]);
    assert.equal(held.posts.length, 1);
    assert.deepEqual(out.failed, []);
    assert.deepEqual(linePens(out.svgs.get('s1')), expected);
  });

  it('with a worker that never answers and is still waited for, merges on the page when its own wait is over', async () => {
    const expected = await onThePage();
    const held = install(600_000);
    const out = await captureSheets([project()], { pensWaitMs: 400 });
    assert.equal(held.posts.length, 1);
    // The worker still on the merge the issue did is let go, but the session keeps its worker: the issue's own wait is no failure of it.
    assert.equal(held.terminated(), true, 'the worker still on the merge the issue did is let go');
    assert.equal(mergesOffThread(heavyDrawing().lines as never), true, 'the next heavy view still goes to a worker');
    assert.deepEqual(out.failed, []);
    assert.deepEqual(linePens(out.svgs.get('s1')), expected);
  });

  it('stops on Cancel while it waits for the pens, with nothing drawn and nothing left behind', async () => {
    const held = install(600_000);
    const control = new AbortController();
    const running = captureSheets([project()], { signal: control.signal });
    const deadline = Date.now() + 20_000;
    while (held.posts.length === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
    assert.equal(held.posts.length, 1);
    const cancelledAt = Date.now();
    control.abort();
    const out = await running;
    assert.ok(Date.now() - cancelledAt < 3000, `${Date.now() - cancelledAt} ms: the Cancel did not wait out the pens`);
    assert.equal(out.cancelled, true);
    assert.deepEqual([out.svgs.size, out.failed.length], [0, 0]);
    assert.equal(document.querySelector('svg[data-sheet-id]'), null, 'the paper drawn out of sight is gone');
  });

  it('says so, in both languages, of a sheet whose pens never came', () => {
    const line = failureLine({ sheet: sheet('v'), reason: 'pens' });
    assert.equal(line.key, 'issue.msg.pensNotDrawn');
    assert.equal(line.params.number, 'A-201');
    assert.match(String(en[line.key]), /\{number\}/);
    assert.match(String(ro[line.key] ?? ''), /\{number\}/);
    assert.notEqual(ro[line.key], en[line.key], 'Romanian has its own words for it');
  });
});
