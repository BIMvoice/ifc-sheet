/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The page of the book in the built-in title block, by the real issue (PDF read back with pdf.js): a book prints "Page n/m" of the book on each
 * of its sheets (the drawing list page in front is not counted); the same sheets printed outside a book carry none; a layout of the
 * project's own that places {Page} gets no second one, and one without it none.
 */
import '@/test/setup-dom.js';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as jspdf from 'jspdf';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { addBook, setSheetInBook } from '@/project/books';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import type { TitleBlockTemplate } from '@/project/title-block-template';
import { openPdf } from '@/test/pdf-read.js';
import { runIssue } from './run.js';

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

/** The project's sheets: the register, three plans and an elevation; the built-in title block unless `template` is set. */
let template: TitleBlockTemplate | undefined;
function project(): void {
  resetProject();
  const views = ['Ground', 'Second', 'Roof', 'South'].map((name) => addProjectView({ kind: 'plan', name, level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never));
  useViewDrawings.setState({ byView: Object.fromEntries(views.map((v) => [v, { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' }])) });
  useProjectStore.setState({
    name: 'Casa', titleBlock: { project: 'Casa' },
    titleBlockTemplate: template,
    schedules: [{ id: 'reg', name: 'Drawing register', kind: 'register', createdAt: 0 }],
    sheets: [
      { ...sheet('sr', 'A-000', 'Drawing register', 'reg') },
      sheet('s1', 'A-101', 'Ground plan', views[0]), sheet('s2', 'A-102', 'Second plan', views[1]), sheet('s3', 'A-201', 'Roof plan', views[2]), sheet('s4', 'A-301', 'South elevation', views[3]),
    ],
  });
}

async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const { pdf, close } = await openPdf(bytes);
  try {
    const out: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) out.push((await (await pdf.getPage(n)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' '));
    return out;
  } finally { await close(); }
}

/** The electrician's book: the register, the roof plan, then the ground plan: three sheets, not in number order. */
function electrician(): string {
  const id = addBook('Electrician');
  for (const s of ['sr', 's3', 's1']) setSheetInBook(id, s, true);
  return id;
}


const PAGE = /Page \d+\/\d+/g;
async function print(book: boolean): Promise<string[]> {
  const id = book ? electrician() : undefined;
  const window = globalThis.window as unknown as { jspdf?: typeof jspdf };
  const prior = window.jspdf;
  window.jspdf = jspdf;
  try {
    const result = await runIssue({ format: 'pdf', ...(id ? { book: id } : {}), name: '', listFirst: book, readModel: async () => null });
    assert.ok(result.pdf);
    return await pageTexts(result.pdf);
  } finally { window.jspdf = prior; }
}

beforeEach(() => { template = undefined; project(); });

describe('the page of a book in the built-in title block', () => {
  it('is written on each sheet of the book, small beside the number, and on none outside a book', { timeout: 120_000 }, async () => {
    const pages = await print(true);
    assert.equal(pages.length, 4);
    assert.deepEqual(pages.slice(1).map((p) => p.match(PAGE)), [['Page 1/3'], ['Page 2/3'], ['Page 3/3']]);
    assert.equal(pages[0].match(PAGE), null, 'the drawing list page in front has none');
    for (const p of await print(false)) assert.equal(p.match(PAGE), null, p);
  });

  it('leaves a layout of the project\'s own as it is', { timeout: 120_000 }, async () => {
    template = { items: [{ id: 'pg', kind: 'text', x: 4, y: 8, size: 3, text: 'Page {Page}' }] };
    project();
    assert.deepEqual((await print(true)).slice(1).map((p) => p.match(PAGE)), [['Page 1/3'], ['Page 2/3'], ['Page 3/3']]);
    template = { items: [{ id: 'n', kind: 'text', x: 4, y: 8, size: 3, text: '{SheetNumber}' }] };
    project();
    for (const p of await print(true)) assert.equal(p.match(PAGE), null, p);
  });
});
