/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * PDF compression off the main thread, in the issue (`pdf-streams.ts`). Where a worker can run, every page of the issued
 * PDF is deflated by it and none by the page, and the issue waits for the worker's answers before it writes the file. The
 * wait is bounded: a worker that goes silent with no error is given up after its time and the page deflates the rest
 * itself, writing the same file; a Cancel while the page waits for the worker's last answers ends the PDF at once.
 *
 * The sheets are drawn by the real sheet paper and written by the real builder. The worker runs in the test's process
 * what `pdf-deflate.worker.ts` runs (`test/deflate-worker-fixture.ts`). Who deflated is read off the deflater itself:
 * each push into fflate's `Zlib` is counted as the worker's while the worker is answering, and as the page's otherwise.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Zlib } from 'fflate';
import * as jspdf from 'jspdf';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { inDeflateWorker, inProcessDeflateWorker, newDeflateLog, workerStreams } from '@/test/deflate-worker-fixture.js';
import { openPdf } from '@/test/pdf-read.js';
import { captureSheets } from './capture.js';
import { buildIssuePdf } from './pdf-build.js';
import { setDeflateWorkerFactoryForTests } from './pdf-streams.js';
import { pdfLabels, planFor, runIssue } from './run.js';

const vp = (id: string, viewId: string) => ({ id, viewId, x: 100, y: 100, scale: 100, width: 150, height: 60, center: null });
const sheet = (id: string, number: string, name: string, viewId: string): ProjectSheet =>
  ({ id, number, name, createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [vp(`p-${id}`, viewId)] }) as unknown as ProjectSheet;

const WALL = [{ x: -2, y: -0.15 }, { x: 2, y: -0.15 }, { x: 2, y: 0.15 }, { x: -2, y: 0.15 }];
const DRAWING = {
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 10, includeHiddenLines: true, creaseAngle: 30, scale: 100 },
  lines: WALL.map((a, i) => ({ line: { start: a, end: WALL[(i + 1) % 4] }, category: 'cut', visibility: 'visible', entityId: 7, ifcType: 'IfcWall', modelIndex: 0, depth: 0 })),
  cutPolygons: [{ polygon: { outer: WALL, holes: [] }, entityId: 7, ifcType: 'IfcWall', modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  bounds: { min: { x: -2, y: -0.15 }, max: { x: 2, y: 0.15 } },
  stats: { cutLineCount: 4, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;

/** Three sheets of one plan each. */
function project(): void {
  resetProject();
  const views = ['One', 'Two', 'Three'].map((name) => addProjectView({ kind: 'plan', name, level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never));
  useViewDrawings.setState({ byView: Object.fromEntries(views.map((v) => [v, { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' }])) });
  useProjectStore.setState({ name: 'Casa', sheets: [sheet('s1', 'A-101', 'Ground', views[0]), sheet('s2', 'A-102', 'Second', views[1]), sheet('s3', 'A-201', 'Roof', views[2])] });
}

/** The fonts as the browser fetches them from `public/`. */
const loadFont = async (url: string) => new Uint8Array(readFileSync(new URL(`../../public${url}`, import.meta.url)));
const realFetch = globalThis.fetch;
const CREATED = new Date(2026, 11, 22, 12, 0, 0);
const FILE_ID = '0123456789abcdef0123456789abcdef';
const isAbort = (err: unknown) => err instanceof Error && err.name === 'AbortError';
const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** Waits a timer at a time until `test` holds; fails, naming `what`, after `ms`. */
async function until(test: () => boolean, what: string, ms = 60_000): Promise<void> {
  const end = Date.now() + ms;
  while (!test()) {
    assert.ok(Date.now() < end, `waited ${ms} ms for ${what}`);
    await sleep(5);
  }
}

/** The pushes into fflate's deflater from here on: the worker's (made while it answers) and the page's (every other). */
function countPushes(): { page: () => number; worker: () => number } {
  let page = 0;
  let worker = 0;
  const push = Zlib.prototype.push;
  mock.method(Zlib.prototype, 'push', function (this: Zlib, chunk: Uint8Array, final?: boolean) {
    if (inDeflateWorker()) worker++;
    else page++;
    return push.call(this, chunk, final);
  });
  return { page: () => page, worker: () => worker };
}

/** The sheets drawn by the real sheet paper, once. */
async function drawn() {
  const plan = planFor({ name: 'P01', date: '2026-12-22', listFirst: false });
  const captured = await captureSheets(plan.sheets.map((s) => s.sheet));
  assert.deepEqual(captured.failed, []);
  return { plan, svgs: captured.svgs };
}

/** What `console.warn` was told of the compression worker (svg2pdf and jsPDF may warn of other things). */
function workerWarnings(): () => unknown[][] {
  const warned = mock.method(console, 'warn', () => {});
  return () => warned.mock.calls.map((c) => c.arguments).filter((args) => String(args[0]).startsWith('[issue] the PDF compression worker'));
}

const build = (d: Awaited<ReturnType<typeof drawn>>, signal?: AbortSignal) =>
  buildIssuePdf(d.plan, d.svgs, 'Casa', pdfLabels(), { loadFont, created: CREATED, fileId: FILE_ID, ...(signal ? { signal } : {}) });

let restore: (() => void) | null = null;

beforeEach(() => {
  project();
  (globalThis.window as unknown as { jspdf?: typeof jspdf }).jspdf = jspdf;
  // The issue's PDF step fetches its fonts from `public/`.
  globalThis.fetch = (async (url: unknown) => new Response((await loadFont(String(url))) as BodyInit, { status: 200 })) as typeof fetch;
});
afterEach(() => {
  restore?.();
  restore = null;
  mock.restoreAll();
  globalThis.fetch = realFetch;
  resetProject();
  useViewDrawings.setState({ byView: {} });
});

describe('PDF compression off the main thread, in an issue', () => {
  it('PDF compression off the main thread: with no worker the page deflates every page itself (the count of the next case is not idle)', async () => {
    restore = setDeflateWorkerFactoryForTests(null);
    const pushes = countPushes();
    const result = await runIssue({ format: 'pdf', name: 'Issue 1', listFirst: false, readModel: async () => null });
    assert.equal(result.lines.at(-1)?.key, 'issue.msg.done');
    assert.ok(result.pdf);
    assert.ok(pushes.page() >= 3, `a push a page at least, on the page: ${pushes.page()}`);
    assert.equal(pushes.worker(), 0);
  });

  it('PDF compression off the main thread: the issue hands every page to the worker, deflates none on the page, and waits for the worker before it writes the file', async () => {
    const log = newDeflateLog();
    const worker = inProcessDeflateWorker(log, { held: true });
    restore = setDeflateWorkerFactoryForTests(() => worker);
    const warnings = workerWarnings();
    const pushes = countPushes();
    let settled = false;
    const issuing = runIssue({ format: 'pdf', name: 'Issue 1', listFirst: false, readModel: async () => null });
    void issuing.then(() => { settled = true; }, () => { settled = true; });

    await until(() => log.finals.includes(true), 'the first page handed to the worker whole');
    // The worker holds its answers: the issue waits for them and writes no file meanwhile.
    for (let i = 0; i < 20; i++) await sleep(10);
    assert.equal(settled, false, 'the issue waits for the worker');
    assert.equal(log.answers.length, 0);

    worker.release();
    const result = await issuing;
    assert.equal(result.lines.at(-1)?.key, 'issue.msg.done');
    assert.ok(result.pdf);
    assert.equal(pushes.page(), 0, 'no page was deflated on the page');
    assert.ok(pushes.worker() >= 3, `the worker deflated: ${pushes.worker()}`);
    assert.equal(workerStreams(log).length, 3, 'each of the three pages is a stream the worker wrote whole');
    assert.deepEqual([log.made, log.ended], [1, 1], 'one worker for the issue, ended once the file is written');
    assert.deepEqual(warnings(), [], 'the worker did not fail');
    const { pdf, close } = await openPdf(result.pdf);
    try {
      assert.equal(pdf.numPages, 3);
    } finally {
      await close();
    }
  });

  it('PDF compression off the main thread: a worker that goes silent after a page is handed over is given up after its time, and the page writes the same file', { timeout: 60_000 }, async () => {
    const sheets = await drawn();
    restore = setDeflateWorkerFactoryForTests(null);
    const alone = await build(sheets);
    const log = newDeflateLog();
    const warnings = workerWarnings();
    // Request 1 is the first page; from the second on the worker answers nothing and says nothing.
    setDeflateWorkerFactoryForTests(() => inProcessDeflateWorker(log, { silentFrom: 2 }), { timeoutMs: 50 });
    const withWorker = await build(sheets);
    assert.ok(log.posts.length >= 2, 'the worker was handed the page it went silent on');
    assert.deepEqual([log.made, log.ended], [1, 1], 'the silent worker is ended, and no second one is made');
    assert.equal(warnings().length, 1, 'the failure is said once');
    assert.match(String(warnings()[0][1]), /did not answer in 50 ms/);
    assert.ok(alone.length > 1000, 'a PDF was written');
    assert.ok(Buffer.from(withWorker).equals(Buffer.from(alone)), 'the same file, byte for byte');
  });

  it('PDF compression off the main thread: a Cancel while the page waits for the worker\'s last answers ends the PDF at once', { timeout: 60_000 }, async () => {
    const sheets = await drawn();
    const log = newDeflateLog();
    restore = setDeflateWorkerFactoryForTests(() => inProcessDeflateWorker(log, { held: true }));
    const control = new AbortController();
    const building = build(sheets, control.signal);
    // The first page is handed over whole: the page takes no further turn and only waits for the worker.
    await until(() => log.finals.includes(true), 'the first page handed to the worker whole');
    const posts = log.posts.length;
    const cancelledAt = performance.now();
    control.abort();
    await assert.rejects(building, isAbort);
    // At once, not when the worker's time (10 s) runs out and the page takes the set back.
    const tookMs = performance.now() - cancelledAt;
    assert.ok(tookMs < 2000, `the PDF ended ${Math.round(tookMs)} ms after the Cancel`);
    assert.equal(log.ended, 1, 'the worker, in the middle of the set, is ended');
    assert.equal(log.posts.length, posts, 'nothing more is handed over');
    assert.equal(log.answers.length, 0, 'the worker never answered');
  });
});
