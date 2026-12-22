/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * PDF compression off the main thread, on a real set: the set the Wall lays out for AC20-FZK-Haus, each view cut by the real
 * generator, each sheet drawn by the real sheet paper (`captureSheets`) and written by the real builder, once with the page
 * deflating its pages and once with the worker (what `pdf-deflate.worker.ts` runs, in the test's process:
 * `test/deflate-worker-fixture.ts`). With the creation date and the file identifier given, the two files are the same, byte for
 * byte, and every page of the second, the drawing list first, is a stream the worker wrote whole.
 */
import '@/test/setup-dom.js';
import { afterEach, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jspdf from 'jspdf';
import { useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import { FZK_HAUS, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { layOutHouseSet, loadHouse } from '@/test/drawing-check-fixture';
import { inProcessDeflateWorker, newDeflateLog, workerStreams } from '@/test/deflate-worker-fixture.js';
import { captureSheets } from './capture.js';
import { buildIssuePdf } from './pdf-build.js';
import { setDeflateWorkerFactoryForTests } from './pdf-streams.js';
import { pdfLabels, planFor } from './run.js';

/** Cutting every view of the set, drawing its sheets and writing the PDF twice. */
const SET_MS = 600_000;
/** The fonts as the browser fetches them from `public/`. */
const loadFont = async (url: string) => new Uint8Array(readFileSync(new URL(`../../public${url}`, import.meta.url)));
const CREATED = new Date(2026, 11, 22, 12, 0, 0);
const FILE_ID = '0123456789abcdef0123456789abcdef';

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
  mock.restoreAll();
});

describe('PDF compression off the main thread, on the set the Wall lays out for AC20-FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  let model: LoadedPlanModel;
  before(async () => { model = await loadHouse(); });

  it('PDF compression off the main thread: the worker and the page write the same PDF of the set, byte for byte', { timeout: SET_MS }, async () => {
    layOutHouseSet();
    // Each view holds the drawing the sheet shows, cut as the drawing tab cuts it; a 3D view is not drawn for a sheet's capture.
    for (const view of useProjectStore.getState().views) {
      if (view.kind === '3d') continue;
      const drawing = await model.planOf(view);
      useViewDrawings.setState((s) => ({ byView: { ...s.byView, [view.id]: { ...EMPTY_VIEW_DRAWING, drawing, status: 'ready' } } }));
    }
    const plan = planFor({ name: 'P01', date: '2026-12-22', listFirst: true });
    assert.ok(plan.sheets.length > 1, `the Wall lays out several sheets: ${plan.sheets.length}`);
    const drawn = await captureSheets(plan.sheets.map((s) => s.sheet));
    assert.deepEqual(drawn.failed.map((f) => `${f.sheet.number}: ${f.reason}`), []);
    assert.equal(drawn.svgs.size, plan.sheets.length);

    const window = globalThis.window as unknown as { jspdf?: typeof jspdf };
    const prior = window.jspdf;
    window.jspdf = jspdf;
    const build = () => buildIssuePdf(plan, drawn.svgs, 'AC20-FZK-Haus', pdfLabels(), { loadFont, created: CREATED, fileId: FILE_ID });
    try {
      restore = setDeflateWorkerFactoryForTests(null);
      const onPage = await build();
      const log = newDeflateLog();
      setDeflateWorkerFactoryForTests(() => inProcessDeflateWorker(log));
      const warned = mock.method(console, 'warn', () => {});
      const offThread = await build();
      const failures = warned.mock.calls.filter((c) => String(c.arguments[0]).startsWith('[issue] the PDF compression worker'));
      assert.equal(failures.length, 0, 'the worker did not fail');
      assert.equal(workerStreams(log).length, plan.sheets.length + 1, 'each page, the drawing list first, is a stream the worker wrote whole');
      assert.deepEqual([log.made, log.ended], [1, 1], 'one worker for the set, ended once the file is written');
      assert.ok(onPage.length > 10_000, `a PDF of the set was written: ${onPage.length} bytes`);
      assert.ok(Buffer.from(offThread).equals(Buffer.from(onPage)), 'the same PDF, byte for byte');
    } finally {
      window.jspdf = prior;
    }
  });
});
