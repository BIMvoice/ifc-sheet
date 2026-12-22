/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Cancel during the PDF step of an issue. The sheets are drawn by the real sheet paper and written by the real builder;
 * the Cancel arrives in a turn of the event loop the builder takes, as a click does. The builder rejects with an
 * `AbortError` and starts no further page; the issue then hands nothing over and records nothing.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jspdf from 'jspdf';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { openPdf } from '@/test/pdf-read.js';
import { captureSheets } from './capture.js';
import { buildIssuePdf } from './pdf-build.js';
import { pdfLabels, planFor, runIssue, type IssueProgress } from './run.js';

declare global { interface Window { jspdf?: unknown } }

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

function project(): void {
  resetProject();
  const views = ['One', 'Two', 'Three'].map((name) => addProjectView({ kind: 'plan', name, level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never));
  useViewDrawings.setState({ byView: Object.fromEntries(views.map((v) => [v, { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' }])) });
  useProjectStore.setState({ name: 'Casa', sheets: [sheet('s1', 'A-101', 'Ground', views[0]), sheet('s2', 'A-102', 'Second', views[1]), sheet('s3', 'A-201', 'Roof', views[2])] });
}

/** The fonts as the browser fetches them from `public/`. */
const loadFont = async (url: string) => new Uint8Array(readFileSync(new URL(`../../public${url}`, import.meta.url)));
const realFetch = globalThis.fetch;
const isAbort = (err: unknown) => err instanceof Error && err.name === 'AbortError';

/** The font fetch of the PDF step, answering after `during` ran: a Cancel placed there arrives while the PDF is being written. */
function fetchFonts(during: () => void = () => {}): { calls: () => number } {
  let calls = 0;
  globalThis.fetch = (async (url: unknown) => {
    calls++;
    during();
    return new Response((await loadFont(String(url))) as BodyInit, { status: 200 });
  }) as typeof fetch;
  return { calls: () => calls };
}

beforeEach(() => {
  project();
  window.jspdf = jspdf;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  resetProject();
  useViewDrawings.setState({ byView: {} });
});

/** The drawn sheets, counting each one the builder starts a page for (it reads a sheet's SVG once, as it starts the page). */
async function drawn() {
  const plan = planFor({ name: 'P01', date: '2026-12-21', listFirst: false });
  const captured = await captureSheets(plan.sheets.map((s) => s.sheet));
  assert.deepEqual(captured.failed, []);
  let started = 0;
  const svgs = new Map(captured.svgs);
  const get = svgs.get.bind(svgs);
  svgs.get = (id) => { started++; return get(id); };
  return { plan, svgs, started: () => started };
}

describe('the issued PDF, cancelled while it is written', () => {
  it('writes every sheet when nobody cancels (the counters of the next cases are not idle)', async () => {
    const { plan, svgs, started } = await drawn();
    let turns = 0;
    const bytes = await buildIssuePdf(plan, svgs, 'Casa', pdfLabels(), { loadFont, signal: new AbortController().signal, turn: async () => { turns++; } });
    assert.equal(started(), 3);
    assert.ok(turns >= 3, `a turn before each sheet at least: ${turns}`);
    const { pdf, close } = await openPdf(bytes);
    try { assert.equal(pdf.numPages, 3); } finally { await close(); }
  });

  it('cancelled after the first sheet: rejects with an AbortError, takes no further turn and starts no further page', async () => {
    const { plan, svgs, started } = await drawn();
    const control = new AbortController();
    let turns = 0;
    let turnsAtCancel = -1;
    const turn = async () => {
      turns++;
      // The first turn taken once sheet 1 has its page: the Cancel arrives in it, as a click would.
      if (started() === 1 && !control.signal.aborted) { control.abort(); turnsAtCancel = turns; }
    };
    await assert.rejects(buildIssuePdf(plan, svgs, 'Casa', pdfLabels(), { loadFont, signal: control.signal, turn }), isAbort);
    assert.ok(turnsAtCancel > 0, 'the Cancel was placed');
    assert.equal(turns, turnsAtCancel, 'no turn after the one the Cancel arrived in');
    assert.equal(started(), 1, 'sheets 2 and 3 were never started');
  });

  it('cancelled before it starts: nothing is loaded into a page', async () => {
    const { plan, svgs, started } = await drawn();
    const control = new AbortController();
    control.abort();
    let turns = 0;
    await assert.rejects(buildIssuePdf(plan, svgs, 'Casa', pdfLabels(), { loadFont, signal: control.signal, turn: async () => { turns++; } }), isAbort);
    assert.deepEqual([started(), turns], [0, 0]);
  });

  it('cancelled while the fonts are fetched: no sheet is started', async () => {
    const { plan, svgs, started } = await drawn();
    const control = new AbortController();
    const slowFont = async (url: string) => { control.abort(); return loadFont(url); };
    await assert.rejects(buildIssuePdf(plan, svgs, 'Casa', pdfLabels(), { loadFont: slowFont, signal: control.signal }), isAbort);
    assert.equal(started(), 0);
  });
});

describe('an issue cancelled during its PDF step', () => {
  const said = (p: IssueProgress) => (p.stage === 'sheet' ? `${p.place}/${p.total} ${p.number}` : 'files');

  it('issues when nobody cancels (the font fetch the next case cancels in is part of the PDF step)', async () => {
    const fonts = fetchFonts();
    const result = await runIssue({ format: 'pdf', name: 'Issue 1', listFirst: false, signal: new AbortController().signal, readModel: async () => null });
    assert.ok(fonts.calls() > 0, 'the PDF step fetched its fonts');
    assert.equal(result.lines.at(-1)?.key, 'issue.msg.done');
    assert.ok(result.pdf);
    assert.equal(useProjectStore.getState().issues?.length, 1);
  });

  it('gives no PDF, records no issue and says it was cancelled, not that something failed', async () => {
    const control = new AbortController();
    const seen: string[] = [];
    const fonts = fetchFonts(() => control.abort());
    const before = useProjectStore.getState();
    const result = await runIssue({ format: 'pdf', name: 'Issue 1', listFirst: false, signal: control.signal, readModel: async () => null, onProgress: (p) => seen.push(said(p)) });
    assert.deepEqual(seen, ['1/3 A-101', '2/3 A-102', '3/3 A-201', 'files'], 'every sheet was drawn: the Cancel came while the files were written');
    assert.ok(fonts.calls() > 0, 'the Cancel was placed inside the PDF step');
    assert.equal(result.pdf, null);
    assert.equal(result.zip, null);
    const keys = result.lines.map((l) => l.key);
    assert.equal(keys.at(-1), 'issue.msg.cancelled');
    assert.ok(!keys.includes('issue.msg.done') && !keys.some((k) => k.startsWith('issue.msg.font')), `nothing is said of a PDF nobody gets: ${keys.join()}`);
    const after = useProjectStore.getState();
    assert.equal(after.issues?.length ?? 0, 0, 'no issue is recorded');
    assert.equal(after.dirty, before.dirty, 'the project is not marked changed');
    assert.equal(after.modelState, before.modelState, 'the model as issued is not moved on');
  });

  it('cancelled while the handover\'s workbooks are made, after the PDF: no package and no record', async () => {
    const control = new AbortController();
    fetchFonts();
    let asked = 0;
    const result = await runIssue({ format: 'handover', name: 'Issue 1', listFirst: false, signal: control.signal, readModel: async () => null, handoverSchedules: async () => { asked++; control.abort(); return []; } });
    assert.equal(asked, 1, 'the PDF was written and the schedules were asked for');
    assert.equal(result.zip, null);
    assert.equal(result.pdf, null);
    assert.equal(result.files, undefined);
    assert.equal(result.lines.at(-1)?.key, 'issue.msg.cancelled');
    assert.equal(useProjectStore.getState().issues?.length ?? 0, 0, 'no issue is recorded');
  });
});
