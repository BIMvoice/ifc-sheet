/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A stepped-into sheet's print, DXF card and print preview, used while a heavy view is still with the pens worker
 * (`sheets/pens-on-paper.ts`). The worker here never answers. Each reads the paper only once it has the view's lines, and
 * gives what the same sheet gives where no worker runs; the preview says the lines are coming until then.
 */
import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DXF_EXPORT } from '@bimvoice/ifcsheet/dxf';
import { cleanup, click, render, waitFor } from '@/test/render.js';
import { heldWorker } from '@/test/pens-worker-fixture.js';
import { buttonNamed, catchWriting, clearHeavySheet, hasPens, heavySheet, identityCtm, linePens, redraw } from '@/test/pens-export-fixture.js';
import { cancelCommand } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import type { ProjectSheet } from '@/project/types';
import { useDxfExportOptions } from '../sheets/dxf-export-options';
import { setPensWorkerForTests } from '../sheets/pens-ahead';
import { sheetDxf } from '../sheets/sheet-dxf';
import { SteppedSheet } from './SteppedSheet.js';

let sheet: ProjectSheet;
let writing: ReturnType<typeof catchWriting>;
let restore: (() => void) | null = null;
let ctmBack: () => void = () => {};

beforeEach(() => {
  cancelCommand();
  sheet = heavySheet();
  clearDraftHistory();
  useDxfExportOptions.setState({ ...DEFAULT_DXF_EXPORT });
  writing = catchWriting();
  ctmBack = identityCtm();
});
afterEach(() => {
  act(() => cancelCommand());
  cleanup();
  restore?.();
  restore = null;
  writing.restore();
  ctmBack();
  clearHeavySheet();
});

const mount = (): HTMLElement => render(<SteppedSheet sheet={sheet} extent={null} proposals={[]} initialFocus={null} onBack={() => {}} onStep={() => {}} />);
const paperOf = (ui: HTMLElement) => ui.querySelector('svg[data-sheet-id]') as SVGSVGElement;
const waiting = (ui: HTMLElement) => paperOf(ui).querySelector('[data-pens-pending]') !== null;
const dxfText = async (blob: Blob) => new TextDecoder('latin1').decode(await blob.arrayBuffer());
const SVG_URL = 'data:image/svg+xml;charset=utf-8,';
/** The picture the open preview shows, as the SVG text it was made from; null while it shows none. */
function previewed(): string | null {
  const src = document.querySelector('[data-print-preview] img')?.getAttribute('src') ?? null;
  return src?.startsWith(SVG_URL) ? decodeURIComponent(src.slice(SVG_URL.length)) : null;
}

/** The sheet where no worker runs (its lines merged on the page, as before the pens worker), `use` done on it; then it is closed. */
function onThePage<T>(use: (ui: HTMLElement) => T): T {
  const back = setPensWorkerForTests(null);
  try {
    const ui = mount();
    assert.equal(waiting(ui), false);
    return use(ui);
  } finally {
    cleanup();
    back();
  }
}

/** The sheet with its heavy view sent to a worker that never answers: the viewport is marked and holds no pen. */
function mountWaiting(): HTMLElement {
  redraw();
  const held = heldWorker();
  restore = setPensWorkerForTests(() => held.worker);
  const ui = mount();
  assert.equal(held.posts.length, 1, 'the view went to the worker');
  assert.equal(waiting(ui), true, 'and its viewport waits for the answer');
  return ui;
}

describe('a stepped-into sheet while a heavy view waits for the pens worker', () => {
  it('print: prints the pens the sheet has with no worker', async () => {
    onThePage((ui) => click(buttonNamed(ui, 'PDF')));
    assert.equal(writing.printed.length, 1);
    const expected = linePens(writing.printed[0]);
    assert.ok(hasPens(expected), 'the sheet has its cut and seen pens');
    const ui = mountWaiting();
    click(buttonNamed(ui, 'PDF'));
    assert.equal(writing.printed.length, 1, 'nothing is printed from a paper without its pens');
    await waitFor(() => writing.printed.length === 2, 'the sheet was printed once the pens were drawn');
    assert.deepEqual(linePens(writing.printed[1]), expected);
  });

  it('the DXF card: writes the file the sheet gives with no worker', async () => {
    onThePage((ui) => {
      click(buttonNamed(ui, 'Export'));
      click(buttonNamed(ui, 'Export DXF'));
    });
    assert.equal(writing.saved.length, 1);
    const expected = await dxfText(writing.saved[0]);
    const ui = mountWaiting();
    // What a DXF read from the waiting paper would be: the same file short of the view's lines.
    const bare = new TextDecoder('latin1').decode(sheetDxf(paperOf(ui), sheet));
    assert.ok(bare.length < expected.length, 'the view\'s lines are in the file with no worker');
    click(buttonNamed(ui, 'Export'));
    click(buttonNamed(ui, 'Export DXF'));
    assert.equal(writing.saved.length, 1, 'nothing is written from a paper without its pens');
    await waitFor(() => writing.saved.length === 2, 'the DXF was written once the pens were drawn');
    assert.equal(await dxfText(writing.saved[1]), expected);
  });

  it('the print preview: says the lines are coming, then shows the pens the sheet has with no worker', async () => {
    const expected = onThePage((ui) => {
      click(buttonNamed(ui, 'Preview at paper size'));
      return linePens(previewed() ?? undefined);
    });
    assert.ok(hasPens(expected), 'the preview of the sheet has its cut and seen pens');
    const ui = mountWaiting();
    click(buttonNamed(ui, 'Preview at paper size'));
    assert.equal(previewed(), null, 'no picture is made of a paper without its pens');
    assert.match(document.querySelector('[data-print-preview] [data-preview-pens="waiting"]')?.textContent ?? '', /Drawing the lines/);
    await waitFor(() => previewed() !== null, 'the preview showed the sheet once the pens were drawn');
    assert.equal(document.querySelector('[data-preview-pens]'), null);
    assert.deepEqual(linePens(previewed() ?? undefined), expected);
  });
});
