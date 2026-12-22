/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The sheet tab's SVG, print and DXF buttons, pressed while a heavy view is still with the pens worker (`pens-on-paper.ts`).
 * The worker here never answers. Each button writes what the same sheet writes where no worker runs, so never a file without
 * the view's lines; and a second press while the first still waits is not a second file.
 */
import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DXF_EXPORT } from '@bimvoice/ifcsheet/dxf';
import { advance, cleanup, click, render, waitFor } from '@/test/render.js';
import { heldWorker } from '@/test/pens-worker-fixture.js';
import { buttonNamed, catchWriting, clearHeavySheet, hasPens, heavySheet, identityCtm, linePens, redraw } from '@/test/pens-export-fixture.js';
import { cancelCommand } from '@/drafting/session';
import type { ProjectSheet } from '@/project/types';
import { useDxfExportOptions } from './dxf-export-options';
import { setPensWorkerForTests } from './pens-ahead';
import { sheetDxf } from './sheet-dxf';
import { SheetView } from './SheetView.js';

let sheet: ProjectSheet;
let writing: ReturnType<typeof catchWriting>;
let restore: (() => void) | null = null;
let ctmBack: () => void = () => {};

beforeEach(() => {
  sheet = heavySheet();
  useDxfExportOptions.setState({ ...DEFAULT_DXF_EXPORT });
  writing = catchWriting();
  ctmBack = identityCtm();
});
afterEach(() => {
  cleanup();
  cancelCommand();
  restore?.();
  restore = null;
  writing.restore();
  ctmBack();
  clearHeavySheet();
});

const paperOf = (ui: HTMLElement) => ui.querySelector('svg[data-sheet-id]') as SVGSVGElement;
const waiting = (ui: HTMLElement) => paperOf(ui).querySelector('[data-pens-pending]') !== null;
const dxfText = async (blob: Blob) => new TextDecoder('latin1').decode(await blob.arrayBuffer());

/** The sheet tab where no worker runs (its lines merged on the page, as before the pens worker), `label` pressed; then the tab is closed. */
function pressedOnThePage(label: string): void {
  const back = setPensWorkerForTests(null);
  try {
    const ui = render(<SheetView sheet={sheet} />);
    assert.equal(waiting(ui), false);
    click(buttonNamed(ui, label));
  } finally {
    cleanup();
    back();
  }
}

/** The sheet tab with its heavy view sent to a worker that never answers: the viewport is marked and holds no pen. */
function mountWaiting(): HTMLElement {
  redraw();
  const held = heldWorker();
  restore = setPensWorkerForTests(() => held.worker);
  const ui = render(<SheetView sheet={sheet} />);
  assert.equal(held.posts.length, 1, 'the view went to the worker');
  assert.equal(waiting(ui), true, 'and its viewport waits for the answer');
  return ui;
}

describe('the sheet tab\'s exports while a heavy view waits for the pens worker', () => {
  it('SVG: writes the pens the sheet has with no worker', async () => {
    pressedOnThePage('SVG');
    assert.equal(writing.saved.length, 1);
    const expected = linePens(await writing.saved[0].text());
    assert.ok(hasPens(expected), 'the sheet has its cut and seen pens');
    const ui = mountWaiting();
    click(buttonNamed(ui, 'SVG'));
    assert.equal(writing.saved.length, 1, 'nothing is written from a paper without its pens');
    await waitFor(() => writing.saved.length === 2, 'the SVG was written once the pens were drawn');
    assert.deepEqual(linePens(await writing.saved[1].text()), expected);
  });

  it('print: prints the pens the sheet has with no worker', async () => {
    pressedOnThePage('PDF / Print');
    assert.equal(writing.printed.length, 1);
    const expected = linePens(writing.printed[0]);
    assert.ok(hasPens(expected), 'the sheet has its cut and seen pens');
    const ui = mountWaiting();
    click(buttonNamed(ui, 'PDF / Print'));
    assert.equal(writing.printed.length, 1, 'nothing is printed from a paper without its pens');
    await waitFor(() => writing.printed.length === 2, 'the sheet was printed once the pens were drawn');
    assert.deepEqual(linePens(writing.printed[1]), expected);
  });

  it('DXF: writes the file the sheet gives with no worker', async () => {
    pressedOnThePage('DXF');
    assert.equal(writing.saved.length, 1);
    const expected = await dxfText(writing.saved[0]);
    const ui = mountWaiting();
    // What a DXF read from the waiting paper would be: the same file short of the view's lines.
    const bare = new TextDecoder('latin1').decode(sheetDxf(paperOf(ui), sheet));
    assert.ok(bare.length < expected.length, 'the view\'s lines are in the file with no worker');
    click(buttonNamed(ui, 'DXF'));
    assert.equal(writing.saved.length, 1, 'nothing is written from a paper without its pens');
    await waitFor(() => writing.saved.length === 2, 'the DXF was written once the pens were drawn');
    assert.equal(await dxfText(writing.saved[1]), expected);
  });

  it('a second press while the first still waits for the pens is ignored: one click, one file', async () => {
    const ui = mountWaiting();
    click(buttonNamed(ui, 'SVG'));
    click(buttonNamed(ui, 'SVG'));
    assert.equal(writing.saved.length, 0);
    await waitFor(() => writing.saved.length > 0, 'the SVG was written once the pens were drawn');
    await advance(200);
    assert.equal(writing.saved.length, 1, 'the second press wrote nothing');
    assert.ok(hasPens(linePens(await writing.saved[0].text())));
    // The paper is free again once the export has run: the next press is a file of its own.
    click(buttonNamed(ui, 'SVG'));
    assert.equal(writing.saved.length, 2);
  });

  // Review of #1173: the one-click guard held the paper, not the export, so a print pressed while the SVG waited was dropped unsaid.
  it('another export pressed while one waits is not ignored: the SVG and the print both come once the pens are drawn', async () => {
    const ui = mountWaiting();
    click(buttonNamed(ui, 'SVG'));
    click(buttonNamed(ui, 'PDF / Print'));
    assert.equal(writing.saved.length + writing.printed.length, 0);
    await waitFor(() => writing.saved.length === 1 && writing.printed.length === 1, 'the SVG and the print were both written');
    assert.ok(hasPens(linePens(writing.printed[0])), 'the print has the view\'s pens');
  });
});
