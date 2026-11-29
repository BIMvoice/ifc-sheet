/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Books, by the real issue (the sheets drawn by the real sheet paper, the PDF written by the real builder and read back with pdf.js):
 * a book of three of the project's sheets, in the book's order, is one PDF with the drawing list first and only those sheets; the
 * register sheet in it lists only them; the title block's page is "n/m" of the book and the sheet numbers are the ones every book shows.
 * The books are kept through save and load, one undo step takes a change back, and a sheet deleted from the project leaves its book
 * without breaking it. Printing a book records no issue.
 */
import '@/test/setup-dom.js';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as jspdf from 'jspdf';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { undoDrafts } from '@/drafting/draft-store';
import { addBook, deleteBook, duplicateBook, moveSheetInBook, renameBook, setSheetInBook } from '@/project/books';
import { parseProjectFile, serializeProject } from '@/project/project-file';
import { addProjectView, projectDocument, removeProjectItem, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { openPdf } from '@/test/pdf-read.js';
import { planFor, runIssue } from './run.js';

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

/** The project's sheets: the register, three plans and an elevation; the title block prints the page ("Page 2/3") beside the number. */
function project(): void {
  resetProject();
  const views = ['Ground', 'Second', 'Roof', 'South'].map((name) => addProjectView({ kind: 'plan', name, level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never));
  useViewDrawings.setState({ byView: Object.fromEntries(views.map((v) => [v, { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' }])) });
  useProjectStore.setState({
    name: 'Casa', titleBlock: { project: 'Casa' },
    titleBlockTemplate: { items: [{ id: 'pg', kind: 'text', x: 4, y: 8, size: 3, text: 'Page {Page} {SheetNumber}' }] },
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

beforeEach(project);

describe('a book, printed', () => {
  it('is one PDF with the drawing list first, then the book\'s three sheets in its order, the register listing only them, pages n/m of the book, numbers unchanged', { timeout: 120_000 }, async () => {
    const book = electrician();
    const window = globalThis.window as unknown as { jspdf?: typeof jspdf };
    const prior = window.jspdf;
    window.jspdf = jspdf;
    try {
      const result = await runIssue({ format: 'pdf', book, name: '', listFirst: true, readModel: async () => null });
      assert.ok(result.pdf, result.lines.map((l) => l.key).join(', '));
      const pages = await pageTexts(result.pdf);
      // The drawing list, then the three sheets.
      assert.equal(pages.length, 4);
      for (const number of ['A-000', 'A-201', 'A-101']) assert.ok(pages[0].includes(number), `the drawing list names ${number}`);
      for (const number of ['A-102', 'A-301']) assert.ok(!pages[0].includes(number), `the drawing list leaves ${number} out`);
      assert.ok(pages[1].includes('Page 1/3 A-000'), pages[1]);
      assert.ok(pages[2].includes('Page 2/3 A-201'), pages[2]);
      assert.ok(pages[3].includes('Page 3/3 A-101'), pages[3]);
      // The register sheet in the book lists the book's sheets only.
      for (const name of ['Roof plan', 'Ground plan']) assert.ok(pages[1].includes(name), `the register lists ${name}`);
      for (const name of ['Second plan', 'South elevation']) assert.ok(!pages[1].includes(name), `the register leaves ${name} out`);
      // The file is named for the book, and nothing is recorded as an issue.
      assert.equal(result.plan.name, 'Electrician');
      assert.equal(useProjectStore.getState().issues?.length ?? 0, 0);
    } finally {
      window.jspdf = prior;
    }
  });

  it('leaves the page numbers of the whole set as they were once the book is printed', { timeout: 120_000 }, async () => {
    const book = electrician();
    const window = globalThis.window as unknown as { jspdf?: typeof jspdf };
    const prior = window.jspdf;
    window.jspdf = jspdf;
    try {
      await runIssue({ format: 'pdf', book, listFirst: false, readModel: async () => null });
      const whole = await runIssue({ format: 'pdf', listFirst: false, readModel: async () => null });
      const pages = await pageTexts(whole.pdf!);
      assert.equal(pages.length, 5);
      assert.ok(pages[1].includes('Page 2/5'), pages[1]);
    } finally {
      window.jspdf = prior;
    }
  });
});

describe('the books of a project', () => {
  it('are kept through save and load, and a sheet may be in several', () => {
    const a = electrician();
    const b = duplicateBook(a, 'Finishes')!;
    setSheetInBook(b, 's3', false);
    setSheetInBook(b, 's2', true);
    renameBook(b, 'Finishes and walls');
    moveSheetInBook(b, 's1', 1);
    const loaded = parseProjectFile(serializeProject(projectDocument()));
    assert.deepEqual(loaded.books, [
      { id: a, name: 'Electrician', sheetIds: ['sr', 's3', 's1'] },
      { id: b, name: 'Finishes and walls', sheetIds: ['sr', 's2', 's1'] },
    ]);
  });

  it('take one undo step back for each change, and a project with none saves no field', () => {
    assert.equal(JSON.parse(serializeProject(projectDocument())).books, undefined);
    const id = electrician();
    const named = useProjectStore.getState().books;
    renameBook(id, 'Sparks');
    assert.equal(useProjectStore.getState().books?.[0].name, 'Sparks');
    undoDrafts();
    assert.deepEqual(useProjectStore.getState().books, named);
    deleteBook(id);
    assert.equal(useProjectStore.getState().books, undefined);
    undoDrafts();
    assert.deepEqual(useProjectStore.getState().books, named);
  });

  it('lose a deleted sheet without breaking: the book prints the sheets it still has', () => {
    const id = electrician();
    removeProjectItem('s3');
    const plan = planFor({ book: id, listFirst: true });
    assert.deepEqual(plan.sheets.map((s) => s.row.number), ['A-000', 'A-101']);
    assert.equal(parseProjectFile(serializeProject(projectDocument())).books?.[0].sheetIds.length, 3);
  });

  it('move a sheet past a deleted one in one step', () => {
    const id = addBook('Three');
    for (const s of ['s1', 's3', 's2']) setSheetInBook(id, s, true);
    removeProjectItem('s3');
    moveSheetInBook(id, 's1', 1);
    assert.deepEqual(planFor({ book: id, listFirst: true }).sheets.map((s) => s.sheet.id), ['s2', 's1']);
  });

  it('print nothing for a book that does not exist, never the whole set', () => {
    assert.equal(planFor({ book: 'gone', listFirst: true }).sheets.length, 0);
  });
});
