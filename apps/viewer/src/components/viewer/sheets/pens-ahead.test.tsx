/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A heavy view's lines are merged in the pens worker (`pens-ahead.ts`), and the viewport on the sheet draws from the answer:
 * marked and without pens the first time, keeping the pens it shows when its drawing changes, never painting an answer for a
 * drawing it no longer shows, and merging on the page when the worker cannot start, dies or stays silent. A small view is
 * merged on the page as before. The pens are compared with the same sheet drawn where no worker runs: the merge on the page.
 */

import '@/test/setup-dom.js';
import { act, useState } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { advance, cleanup, render, waitFor } from '@/test/render.js';
import { heavyDrawing, heldWorker, type HeldWorker } from '@/test/pens-worker-fixture.js';
import { addProjectSheet, addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectSheet, ProjectView, SheetViewport } from '@/project/types';
import { SheetPaper } from './SheetPaper';
import { hasMergedLines, type StyleItem, type ViewStyler } from '@bimvoice/ifcsheet';
import { mergeOffThread, PENS_WORKER_MIN_LINES, setPensWorkerForTests } from './pens-ahead';
import { whenPensDrawn } from './pens-on-paper';
import { Toaster } from '@/components/ui/toast';

let view: ProjectView;
let sheet: ProjectSheet;
let restore: (() => void) | null = null;
let show: (drawing: Drawing2D) => void = () => {};

beforeEach(() => {
  resetProject();
  const viewId = addProjectView({ kind: 'plan', name: 'Ground floor', level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never);
  view = useProjectStore.getState().views.find((v) => v.id === viewId)!;
  const id = addProjectSheet('Plans');
  const viewport: SheetViewport = { id: `vp-${id}`, viewId, x: 200, y: 150, scale: 100, width: 0, height: 0, center: null };
  useProjectStore.setState((s) => ({ sheets: s.sheets.map((x) => (x.id === id ? { ...x, viewports: [viewport] } : x)) }));
  sheet = useProjectStore.getState().sheets.find((s) => s.id === id)!;
});
afterEach(() => {
  cleanup();
  restore?.();
  restore = null;
});

/** The sheet, showing `first` until `show` gives it another drawing. */
function Paper({ first }: { first: Drawing2D }) {
  const [drawing, setDrawing] = useState(first);
  show = setDrawing;
  return <SheetPaper sheet={sheet} projectName="House" content={() => ({ view, drawing, drafts: [] })} layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />;
}

const mount = (drawing: Drawing2D): SVGSVGElement => render(<Paper first={drawing} />).querySelector('svg')!;
const waiting = (svg: Element) => svg.querySelector('[data-pens-pending]') !== null;
/** The viewport's line pens as drawn: layer, colour, width and path. */
const pens = (svg: Element) => [...svg.querySelectorAll('[data-viewport-id] path[data-dxf-layer]')]
  .filter((p) => ['CUT', 'SEEN', 'HIDDEN'].includes(p.getAttribute('data-dxf-layer') ?? ''))
  .map((p) => [p.getAttribute('data-dxf-layer'), p.getAttribute('stroke'), p.getAttribute('stroke-width'), p.getAttribute('d')]);
const answer = (held: HeldWorker, index: number) => act(async () => { held.answer(index); });

/** The pens of a drawing like `make()`'s where no worker runs: the merge on the page, as before the pens worker. */
function onThePage(make: () => Drawing2D): ReturnType<typeof pens> {
  const back = setPensWorkerForTests(null);
  try {
    const svg = mount(make());
    assert.equal(waiting(svg), false);
    const out = pens(svg);
    assert.ok(out.length >= 2 && out.every((p) => (p[3] ?? '').length > 0), 'the sheet drew cut and seen pens');
    return out;
  } finally {
    cleanup();
    back();
  }
}

/** A worker the test answers by hand, installed for the test. */
function install(options: { timeoutMs?: number } = {}): HeldWorker {
  const held = heldWorker();
  restore = setPensWorkerForTests(() => held.worker, options);
  return held;
}

describe('a heavy view on a sheet, its lines merged in the pens worker', () => {
  it('is marked and drawn without pens the first time, then draws the pens the merge on the page gives', async () => {
    const expected = onThePage(() => heavyDrawing());
    const held = install();
    const svg = mount(heavyDrawing());
    assert.equal(held.posts.length, 1, 'the merge went to the worker');
    assert.equal(held.posts[0].packed.marks.length >= PENS_WORKER_MIN_LINES, true);
    assert.equal(waiting(svg), true, 'the viewport says its pens are still coming');
    assert.deepEqual(pens(svg), [], 'and holds no pen made without the merge');
    await answer(held, 0);
    assert.equal(waiting(svg), false);
    assert.deepEqual(pens(svg), expected);
  });

  it('keeps the pens it shows when its drawing changes, until the new ones are in', async () => {
    const first = onThePage(() => heavyDrawing());
    const second = onThePage(() => heavyDrawing(0.25));
    assert.notDeepEqual(second, first);
    const held = install();
    const svg = mount(heavyDrawing());
    await answer(held, 0);
    assert.deepEqual(pens(svg), first);
    act(() => show(heavyDrawing(0.25)));
    assert.equal(held.posts.length, 2);
    assert.equal(waiting(svg), true);
    assert.deepEqual(pens(svg), first, 'the drawing the person is looking at is not blanked');
    await answer(held, 1);
    assert.equal(waiting(svg), false);
    assert.deepEqual(pens(svg), second);
  });

  it('never paints an answer for a drawing it no longer shows', async () => {
    const second = onThePage(() => heavyDrawing(0.25));
    const held = install();
    const svg = mount(heavyDrawing());
    // The drawing changes before the worker has answered for the first one.
    act(() => show(heavyDrawing(0.25)));
    assert.equal(held.posts.length, 1, 'one merge at a time: the second waits its turn');
    await answer(held, 0);
    assert.equal(waiting(svg), true, 'the answer for the first drawing leaves the viewport waiting');
    assert.deepEqual(pens(svg), [], 'and paints nothing');
    assert.equal(held.posts.length, 2);
    await answer(held, 1);
    assert.equal(waiting(svg), false);
    assert.deepEqual(pens(svg), second);
  });

  it('merges on the page when the worker does not answer in time, and from then on', async () => {
    const expected = onThePage(() => heavyDrawing());
    const held = install({ timeoutMs: 60 });
    const svg = mount(heavyDrawing());
    assert.equal(waiting(svg), true);
    await waitFor(() => !waiting(svg), 'the viewport fell back to the merge on the page');
    assert.deepEqual(pens(svg), expected);
    assert.equal(held.terminated(), true, 'the silent worker is let go');
    // A late answer changes nothing, and the next heavy view does not wait for a worker that failed.
    await answer(held, 0);
    assert.deepEqual(pens(svg), expected);
    cleanup();
    const again = mount(heavyDrawing());
    assert.equal(waiting(again), false);
    assert.deepEqual(pens(again), expected);
    assert.equal(held.posts.length, 1);
  });

  it('merges on the page when the worker dies', async () => {
    const expected = onThePage(() => heavyDrawing());
    const held = install();
    const svg = mount(heavyDrawing());
    assert.equal(waiting(svg), true);
    await act(async () => { held.crash(); });
    assert.equal(waiting(svg), false);
    assert.deepEqual(pens(svg), expected);
  });

  it('merges on the page when the worker cannot start', async () => {
    const expected = onThePage(() => heavyDrawing());
    restore = setPensWorkerForTests(() => { throw new Error('no worker here'); });
    const svg = mount(heavyDrawing());
    await advance(0);
    assert.equal(waiting(svg), false);
    assert.deepEqual(pens(svg), expected);
  });

  it('leaves a small view to the page: no mark, nothing sent', () => {
    const small = () => heavyDrawing(0, 400);
    const expected = onThePage(small);
    const held = install();
    const svg = mount(small());
    assert.equal(waiting(svg), false);
    assert.equal(held.posts.length, 0);
    assert.deepEqual(pens(svg), expected);
  });
});

// An export of the sheet on screen (the DXF, SVG and print buttons) reads the paper as drawn: it must not write a viewport that
// is still waiting for its pens, which would be a file without that view's lines.
describe('an export of a sheet on screen waits for its pens', () => {
  it('runs at once when no viewport waits', () => {
    const svg = mount(heavyDrawing(0, 400));
    let ran = false;
    whenPensDrawn(svg, () => { ran = true; });
    assert.equal(ran, true);
  });

  it('merges on the page what the worker still has and writes the pens it gives, the worker never answering', async () => {
    const expected = onThePage(() => heavyDrawing());
    const held = install();
    const svg = mount(heavyDrawing());
    assert.equal(waiting(svg), true);
    let written: ReturnType<typeof pens> | null = null;
    whenPensDrawn(svg, () => { written = pens(svg); });
    assert.equal(written, null, 'not written from a paper without its pens');
    await waitFor(() => written !== null, 'the export ran once the pens were drawn');
    assert.deepEqual(written, expected);
    assert.equal(held.posts.length, 1, 'nothing more was asked of the worker');
  });

  it('writes nothing, and says so, when a viewport still waits after the time allowed', async () => {
    const ui = render(<><Toaster /><svg><g data-pens-pending="true" /></svg></>);
    let ran = false;
    whenPensDrawn(ui.querySelector('svg')!, () => { ran = true; }, 30);
    await advance(120);
    assert.equal(ran, false);
    assert.match(ui.ownerDocument.body.textContent ?? '', /not exported/);
  });
});

describe('the pens worker, when a view\'s merge fails on the page', () => {
  // A view whose merge throws on the page (here a line whose end cannot be read, as packing does) must not leave the views queued
  // behind it waiting for ever: each is answered, the failing one unmerged (its render then merges it and fails there, as before).
  it('answers every view queued behind it, and merges those it can', async () => {
    const held = install();
    const styler = { line: () => ({ visible: true, weight: 0.25, kind: 'seen', restyled: false }) } as unknown as ViewStyler;
    const linesOf = (d: Drawing2D) => d.lines as unknown as StyleItem[];
    const first = linesOf(heavyDrawing()), after = linesOf(heavyDrawing(10));
    const bad = linesOf(heavyDrawing(20)).map((l, i) => (i === 0 ? { ...l, line: { get start(): never { throw new Error('this line has no start'); }, end: { x: 0, y: 0 } } } : l));
    const answered: string[] = [];
    void mergeOffThread(first, styler).then(() => answered.push('first'));
    void mergeOffThread(bad, styler).then(() => answered.push('bad'));
    void mergeOffThread(after, styler).then(() => answered.push('after'));
    assert.equal(held.posts.length, 1, 'one merge at a time in the worker');
    held.crash();
    await new Promise((settle) => setTimeout(settle, 0));
    assert.deepEqual(answered, ['first', 'bad', 'after']);
    assert.equal(hasMergedLines(first, styler), true);
    assert.equal(hasMergedLines(bad, styler), false, 'the failing view is answered unmerged');
    assert.equal(hasMergedLines(after, styler), true, 'the view behind it is merged');
  });
});
