/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Issuing the same project twice gives the same PDF, byte for byte, but for the two fields jsPDF stamps on every
 * document: the creation date and the file identifier (`/ID`, random). Both can be given (`PdfOptions.created`,
 * `PdfOptions.fileId`), and then nothing differs. The second issue runs in the same process as the first, on sheets
 * drawn again by the real sheet paper (`captureSheets`): what the first left behind (the memos of the sheet's content,
 * React's id counter) must not change what the second writes.
 */
import '@/test/setup-dom.js';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jspdf from 'jspdf';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { captureSheets } from './capture.js';
import { buildIssuePdf, type PdfOptions } from './pdf-build.js';
import { pdfLabels, planFor } from './run.js';

const vp = (id: string, viewId: string, scale: number, y: number) => ({ id, viewId, x: 100, y, scale, width: 150, height: 60, center: null });
const sheet = (id: string, number: string, name: string, viewports: ReturnType<typeof vp>[]) =>
  ({ id, number, name, createdAt: 0, paper: 'A3', orientation: 'landscape', viewports }) as unknown as ProjectSheet;

/** One wall cut 4 m by 0.3 m with a hidden edge beside it: a fill, cut lines, a dashed line and (the walls are hatched) hatch lines. */
const WALL_CUT = [{ x: -2, y: -0.15 }, { x: 2, y: -0.15 }, { x: 2, y: 0.15 }, { x: -2, y: 0.15 }];
const DRAWING = {
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 10, includeHiddenLines: true, creaseAngle: 30, scale: 100 },
  lines: [
    ...WALL_CUT.map((a, i) => ({ line: { start: a, end: WALL_CUT[(i + 1) % 4] }, category: 'cut', visibility: 'visible', entityId: 7, ifcType: 'IfcWall', modelIndex: 0, depth: 0 })),
    { line: { start: { x: -2, y: 0.6 }, end: { x: 2, y: 0.6 } }, category: 'projection', visibility: 'hidden', entityId: 9, ifcType: 'IfcSlab', modelIndex: 0, depth: 2 },
  ],
  cutPolygons: [{ polygon: { outer: WALL_CUT, holes: [] }, entityId: 7, ifcType: 'IfcWall', modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  bounds: { min: { x: -2, y: -0.15 }, max: { x: 2, y: 0.6 } },
  stats: { cutLineCount: 4, projectionLineCount: 1, hiddenLineCount: 1, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;

/** The fonts as the browser fetches them from `public/`. */
const loadFont = async (url: string) => new Uint8Array(readFileSync(new URL(`../../public${url}`, import.meta.url)));

const CREATED = new Date(2026, 9, 19, 12, 0, 0);
const FILE_ID = '0123456789abcdef0123456789abcdef';

/** A project of one plan on two sheets, a drafted line on it. */
function project(): void {
  const view = addProjectView({ kind: 'plan', name: 'Ground floor plan', level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100, graphics: { categories: { walls: { cutHatch: 'BRICK' } } } } as never);
  useViewDrawings.setState({ byView: { [view]: { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' } } });
  useProjectStore.setState({
    draftLayers: [{ id: 'L1', name: 'Walls', color: '#000000', visible: true, locked: false, lineWeight: 0.35 }],
    drafts: [{ id: 'd1', viewId: view, layerId: 'L1', shape: { type: 'line', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }, params: {} }],
    sheets: [sheet('s2', 'A-102', 'Second floor plan', [vp('p3', view, 100, 100)]), sheet('s1', 'A-101', 'Ground floor plan', [vp('p1', view, 50, 100), vp('p2', view, 100, 200)])],
  });
}

/** The project as it stands, drawn and written: one issue. */
async function issue(options: Pick<PdfOptions, 'created' | 'fileId' | 'archival'>): Promise<Uint8Array> {
  const plan = planFor({ name: 'P01', date: '2026-10-19', listFirst: true });
  const drawn = await captureSheets(plan.sheets.map((s) => s.sheet));
  assert.deepEqual(drawn.failed, []);
  const window = globalThis.window as unknown as { jspdf?: typeof jspdf };
  const prior = window.jspdf;
  window.jspdf = jspdf;
  try {
    return await buildIssuePdf(plan, drawn.svgs, 'House', pdfLabels(), { loadFont, ...options });
  } finally {
    window.jspdf = prior;
  }
}

const latin1 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');
/** The file with its identifier and its creation date blanked: the two fields that may differ. */
const withoutStamps = (bytes: Uint8Array): string => latin1(bytes)
  .replace(/\/ID \[ <[0-9A-F]{32}> <[0-9A-F]{32}> \]/, '/ID [ <> <> ]')
  .replace(/\/CreationDate \(D:[^)]*\)/, '/CreationDate ()');

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: {} });
});

describe('the same issue, written twice', () => {
  it('is the same PDF byte for byte when the creation date and the file identifier are given', async () => {
    project();
    const first = await issue({ created: CREATED, fileId: FILE_ID });
    const second = await issue({ created: CREATED, fileId: FILE_ID });
    assert.ok(first.length > 1000, 'a PDF was written');
    assert.ok(latin1(first).includes(`/ID [ <${FILE_ID.toUpperCase()}> <${FILE_ID.toUpperCase()}> ]`), 'the file states the identifier it was given');
    assert.equal(Buffer.compare(Buffer.from(first), Buffer.from(second)), 0, 'the second issue is the first, byte for byte');
  });

  it('is the same archival PDF too, its XMP packet included', async () => {
    project();
    const first = await issue({ created: CREATED, fileId: FILE_ID, archival: true });
    const second = await issue({ created: CREATED, fileId: FILE_ID, archival: true });
    assert.equal(Buffer.compare(Buffer.from(first), Buffer.from(second)), 0);
  });

  it('differs only by its identifier and its creation date when they are left to jsPDF', async () => {
    project();
    const first = await issue({ created: CREATED });
    const second = await issue({ created: new Date(2026, 9, 20, 8, 30, 0) });
    const id = (bytes: Uint8Array) => /\/ID \[ <([0-9A-F]{32})>/.exec(latin1(bytes))?.[1];
    assert.ok(id(first) && id(second), 'each file has an identifier');
    assert.notEqual(id(first), id(second), 'a file left to jsPDF gets an identifier of its own');
    assert.notEqual(latin1(first), latin1(second));
    assert.equal(withoutStamps(first), withoutStamps(second), 'nothing else differs');
  });

  it('refuses an identifier that is not 32 hexadecimal digits, where jsPDF would write a random one in its place', async () => {
    project();
    await assert.rejects(issue({ created: CREATED, fileId: 'not-an-id' }), /32 hexadecimal digits/);
  });
});
