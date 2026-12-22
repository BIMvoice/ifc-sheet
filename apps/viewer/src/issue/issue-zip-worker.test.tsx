/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ZIP compression off the main thread, in the real issue: a project of three sheets with the committed FZK model open is
 * issued as a handover package, its sheets drawn and its PDF written as for anyone, and the package is written by the
 * worker (`issue-zip-client.ts`). The worker's package is the page's, byte for byte; with a worker the issue never writes a
 * ZIP on the page, for the package or for the zipped SVG and DXF sets; a large model, held compressed in blocks, goes to
 * the worker as its blocks and is never read whole on the page; and a Cancel while the worker writes ends the issue at
 * once, with nothing handed over and nothing recorded.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jspdf from 'jspdf';
import { unzipSync } from 'fflate';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { compressSource, compressSourceInPlace, contiguousSourceBytes, type IfcSourceBytes } from '@ifc-lite/parser';
import { useViewerStore } from '@/store';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { inProcessZipWorker, newZipLog, type ZipLog, type ZipWorkerOptions } from '@/test/issue-zip-worker-fixture.js';
import { inflatedFiles, zipIssueFiles, type IssueZip, type ZipFile } from './issue-zip.js';
import { setIssueZipForTests } from './issue-zip-client.js';
import { runIssue, type IssueFormat } from './run.js';

declare global { interface Window { jspdf?: unknown } }

const FZK = new Uint8Array(readFileSync(new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)));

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

/** The FZK model open with this source. */
const openModel = (source: IfcSourceBytes) =>
  useViewerStore.setState({ models: new Map([['m1', { name: 'AC20-FZK-Haus.ifc', visible: true, ifcDataStore: { source } }]]) } as never);

/** Three sheets of one drawn plan, and the FZK model open as it was loaded. */
function project(): void {
  resetProject();
  const view = addProjectView({ kind: 'plan', name: 'Plan', level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never);
  useViewDrawings.setState({ byView: { [view]: { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' } } });
  useProjectStore.setState({ name: 'Haus', sheets: [sheet('s1', 'A-101', 'Ground floor', view), sheet('s2', 'A-102', 'Upper floor', view), sheet('s3', 'A-201', 'Elevations', view)] });
  openModel(contiguousSourceBytes(FZK));
}

const loadFont = (url: string) => Promise.resolve(new Uint8Array(readFileSync(new URL(`../../public${url}`, import.meta.url))));
const realFetch = globalThis.fetch;

beforeEach(() => {
  project();
  window.jspdf = jspdf as never;
  globalThis.fetch = (async (url: unknown) => new Response((await loadFont(String(url))) as BodyInit, { status: 200 })) as typeof fetch;
});

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
  mock.restoreAll();
  globalThis.fetch = realFetch;
  useViewerStore.setState({ models: new Map() } as never);
  resetProject();
});

const issue = (format: IssueFormat, signal?: AbortSignal) => runIssue({ format, name: 'Issue 1', date: '2026-10-25', listFirst: false, readModel: async () => null, signal });
const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

/** The worker and the page's writer, both counted. */
function withWorker(options: ZipWorkerOptions = {}, timeoutMs?: number): { log: ZipLog; pageZips: () => number } {
  const log = newZipLog();
  let pageZips = 0;
  restore = setIssueZipForTests({ worker: () => inProcessZipWorker(log, options), onPage: (r: IssueZip) => { pageZips++; return zipIssueFiles(r); }, timeoutMs });
  return { log, pageZips: () => pageZips };
}

describe('ZIP compression off the main thread: the handover with the FZK model in it', () => {
  it('is written by the worker, and is the bytes the page writes of the same files', async () => {
    const { log, pageZips } = withWorker();
    const result = await issue('handover');
    assert.ok(result.zip, result.lines.map((l) => l.key).join());
    assert.deepEqual([log.made, log.requests.length, pageZips()], [1, 1, 0], 'one worker wrote it, the page did not');
    const [handed] = log.requests;
    assert.deepEqual(handed.files.map(([name]) => name), result.files, 'the worker was handed the package\'s files, in order');
    assert.equal(handed.date, '2026-10-25', 'dated to the issue');
    assert.ok(same(zipIssueFiles(inflatedFiles(handed)), result.zip), 'the page\'s ZIP of the same files is the worker\'s, byte for byte');
    const entries = unzipSync(result.zip);
    assert.ok(same(entries['AC20-FZK-Haus.ifc'], FZK), 'the model byte for byte');
    assert.equal(FZK.byteLength, readFileSync(new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)).byteLength, 'the open model keeps its bytes: a copy was handed over');
    assert.equal(useProjectStore.getState().issues?.length, 1, 'the issue is recorded');
  });

  it('written on the page when the worker fails, is the bytes the worker would have written of the same files', async () => {
    const warned = mock.method(console, 'warn', () => {});
    const { log, pageZips } = withWorker({ fail: 'reply' });
    const result = await issue('handover');
    assert.ok(result.zip);
    const said = warned.mock.calls.filter((c) => String(c.arguments[0]).startsWith('[issue] the ZIP worker')).length;
    assert.deepEqual([log.requests.length, log.ended, pageZips(), said], [1, 1, 1, 1], 'handed over, ended, written on the page, said once');
    assert.ok(same(zipIssueFiles(inflatedFiles(log.requests[0])), result.zip), 'the same bytes');
    assert.ok(same(unzipSync(result.zip)['AC20-FZK-Haus.ifc'], FZK));
  });
});

describe('ZIP compression off the main thread: a large model, held compressed in blocks', () => {
  /** The FZK model as the viewer holds a large one: compressed in blocks by the parser's own codec, in small blocks so there are many. */
  function heldInBlocks(): IfcSourceBytes {
    const source = contiguousSourceBytes(FZK.slice());
    assert.ok(compressSourceInPlace(source, compressSource(FZK, 64 * 1024)), 'compressed in place');
    assert.equal(source.isResident, false, 'held in blocks');
    return source;
  }

  it('goes to the worker as its blocks: the page never reads it whole, and the package is the one of its plain bytes', async () => {
    const blocked = heldInBlocks();
    const readWhole = mock.method(blocked, 'materialize');
    openModel(blocked);
    const { log, pageZips } = withWorker();
    const result = await issue('handover');
    assert.ok(result.zip, result.lines.map((l) => l.key).join());
    assert.equal(readWhole.mock.callCount(), 0, 'the page never read the model whole');
    assert.deepEqual([log.requests.length, pageZips()], [1, 0], 'written by the worker');
    const [handed] = log.requests;
    const model = handed.files.find(([name]) => name === 'AC20-FZK-Haus.ifc')?.[1];
    assert.ok(model && !(model instanceof Uint8Array) && model.kind === 'blocked', 'the model was handed over as its blocks');
    // The same files with the model as its plain bytes, as a model held whole goes: the same package, byte for byte.
    const plain = handed.files.map(([name, content]): ZipFile => [name, content instanceof Uint8Array ? content : FZK]);
    assert.ok(same(zipIssueFiles({ date: handed.date, files: plain }), result.zip), 'the package of a plain source of the same bytes');
    assert.ok(same(unzipSync(result.zip)['AC20-FZK-Haus.ifc'], FZK), 'the model byte for byte');
    readWhole.mock.restore();
    assert.ok(same(blocked.materialize(), FZK), 'the open model still holds its blocks, whole');
  });

  it('written on the page when the worker fails: the model is read whole there, once, and the package is the same', async () => {
    mock.method(console, 'warn', () => {});
    const blocked = heldInBlocks();
    const readWhole = mock.method(blocked, 'materialize');
    openModel(blocked);
    const { log, pageZips } = withWorker({ fail: 'reply' });
    const result = await issue('handover');
    assert.ok(result.zip);
    assert.deepEqual([pageZips(), readWhole.mock.callCount()], [1, 1], 'written on the page, the model read whole once');
    assert.ok(same(zipIssueFiles(inflatedFiles(log.requests[0])), result.zip), 'the bytes the worker would have written');
    assert.ok(same(unzipSync(result.zip)['AC20-FZK-Haus.ifc'], FZK));
  });
});

describe('ZIP compression off the main thread: the issue does not write its ZIP on the page when a worker can', () => {
  for (const format of ['handover', 'svg', 'dxf'] as const) {
    it(`${format}: the worker writes it, the page never does`, async () => {
      const { log, pageZips } = withWorker();
      const result = await issue(format);
      assert.equal(result.lines.at(-1)?.key, 'issue.msg.done');
      assert.ok(result.zip);
      assert.deepEqual([log.requests.length, pageZips()], [1, 0]);
    });
  }

  it('where no worker can run, the page writes it, once (what the case above counts)', async () => {
    const pageZips = { n: 0 };
    restore = setIssueZipForTests({ worker: null, onPage: (r) => { pageZips.n++; return zipIssueFiles(r); } });
    const result = await issue('handover');
    assert.ok(result.zip);
    assert.equal(pageZips.n, 1);
  });
});

describe('ZIP compression off the main thread: Cancel while the worker writes the package', () => {
  it('ends the issue in the task the Cancel came in: no package, no record, the worker ended, nothing written on the page', { timeout: 60_000 }, async () => {
    const control = new AbortController();
    let settled = false;
    let settledByNextTask: boolean | null = null;
    let checked!: () => void;
    const check = new Promise<void>((resolve) => { checked = resolve; });
    // The Cancel comes as a click does, in a task of its own once the files are handed over; the worker, at work, never answers.
    const onPost = () => setTimeout(() => {
      control.abort();
      setTimeout(() => { settledByNextTask = settled; checked(); }, 0);
    }, 0);
    const { log, pageZips } = withWorker({ silent: 'after-start', onPost }, 60_000);
    const before = useProjectStore.getState();
    const running = issue('handover', control.signal).finally(() => { settled = true; });
    // An issue that ended before its package reached the worker fails here, not on the test's time limit.
    await Promise.race([check, running.then((r) => assert.ok(log.requests.length > 0, `over before the ZIP step: ${r.lines.map((l) => l.key).join()}`))]);
    await check;
    assert.equal(settledByNextTask, true, 'the issue was over before the next task after the Cancel');
    const result = await running;
    assert.equal(result.lines.at(-1)?.key, 'issue.msg.cancelled');
    assert.deepEqual([result.zip, result.pdf, result.files], [null, null, undefined], 'nothing handed over');
    assert.deepEqual([log.requests.length, log.ended, pageZips()], [1, 1, 0], 'the files were with the worker, it is ended, and the page wrote nothing instead');
    assert.equal(useProjectStore.getState().issues?.length ?? 0, 0, 'no issue is recorded');
    assert.equal(useProjectStore.getState().dirty, before.dirty, 'the project is not marked changed');
  });
});
