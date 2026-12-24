/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The links of the issued PDF, read back with pdf.js: the drawing list's rows and the references of a section's, an elevation's
 * and a detail's mark each open the page of the sheet they name, stand on their text, and are left out for a sheet not issued.
 */
import '@/test/setup-dom.js';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jspdf from 'jspdf';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { DETAIL_LINK } from '@bimvoice/ifcsheet';
import { resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { openPdf } from '@/test/pdf-read.js';
import { captureSheets } from './capture.js';
import { buildIssuePdf } from './pdf-build.js';
import { pageLinks, referenceLinks } from './pdf-links.js';
import { pdfLabels, planFor } from './run.js';

const MM = 72 / 25.4;
const loadFont = async (url: string) => new Uint8Array(readFileSync(new URL(`../../public${url}`, import.meta.url)));

const WALL = [{ x: -5, y: -4 }, { x: 5, y: -4 }, { x: 5, y: 4 }, { x: -5, y: 4 }];
const DRAWING = {
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 10, includeHiddenLines: true, creaseAngle: 30, scale: 100 },
  lines: WALL.map((a, i) => ({ line: { start: a, end: WALL[(i + 1) % 4] }, category: 'cut', visibility: 'visible', entityId: 7, ifcType: 'IfcWall', modelIndex: 0, depth: 0 })),
  cutPolygons: [], projectionPolygons: [], bounds: { min: WALL[0], max: WALL[2] },
  stats: { cutLineCount: 4, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;

const elevation = (direction: string) => ({ id: `e-${direction}`, kind: 'elevation', name: direction, direction, createdAt: 0 });
const VIEWS = [
  { id: 'plan', kind: 'plan', name: 'Ground floor plan', level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100, createdAt: 0 },
  elevation('south'), elevation('west'),
  { id: 'sec', kind: 'section', name: 'Section A', createdAt: 0, plane: { axis: 'front', offset: 0, flipped: false, custom: { normal: [0, 0, 1], distance: 0, pickedAt: [0, 0, 0], tangent: [1, 0, 0], bitangent: [0, 1, 0] } } },
  { id: 'det', kind: 'plan', name: 'Detail 1', level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 20, createdAt: 0, detail: { of: 'plan', min: { x: 1, y: 1 }, max: { x: 3, y: 3 }, number: 1 } },
] as unknown as ProjectView[];

const vp = (viewId: string, scale = 100) => ({ id: `v-${viewId}`, viewId, x: 200, y: 130, scale, width: 0, height: 0, center: null });
const sheet = (id: string, number: string, paper: string, ...viewports: ReturnType<typeof vp>[]) => ({ id, number, name: `Sheet ${number}`, createdAt: 0, paper, orientation: 'landscape', viewports }) as unknown as ProjectSheet;
/** On papers of different sizes, so a target measured on another page's height would show. */
const SHEETS = [sheet('s1', 'A-101', 'A3', vp('plan')), sheet('s2', 'A-201', 'A2', vp('e-south')), sheet('s3', 'A-202', 'A3', vp('e-west')), sheet('s4', 'A-301', 'A1', vp('sec')), sheet('s5', 'A-901', 'A3', vp('det', 20))];

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: Object.fromEntries(VIEWS.map((v) => [v.id, { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' as const }])) });
  useProjectStore.setState({
    views: VIEWS, sheets: SHEETS,
    draftLayers: [{ id: 'L1', name: 'Notes', color: '#000000', visible: true, locked: false, lineWeight: 0.35 }],
    drafts: [
      { id: 'd1', viewId: 'plan', layerId: 'L1', shape: { type: 'text', p: { x: 1, y: 1 }, text: '1/A-901', height: 0.35, rotation: 0 }, params: { [DETAIL_LINK]: 'det' } },
      { id: 'd2', viewId: 'plan', layerId: 'L1', shape: { type: 'text', p: { x: -3, y: 2 }, text: 'see 1 / A-301', height: 0.35, rotation: 0 }, params: {} },
    ],
  });
});

/** The set as a PDF without the sheets `without`, and every link in it: the page it is on, the sheet number its target's bookmark says, its box in mm from the top left. */
async function issued(without: readonly string[] = []) {
  const whole = planFor({ name: 'P01', date: '2026-10-19', listFirst: true });
  const plan = { ...whole, sheets: whole.sheets.filter(({ sheet: s }) => !without.includes(s.number)) };
  const drawn = await captureSheets(plan.sheets.map((s) => s.sheet));
  assert.deepEqual(drawn.failed, []);
  const window = globalThis.window as unknown as { jspdf?: typeof jspdf };
  const prior = window.jspdf;
  window.jspdf = jspdf;
  let bytes: Uint8Array;
  try { bytes = await buildIssuePdf(plan, drawn.svgs, 'House', pdfLabels(), { loadFont }); } finally { window.jspdf = prior; }
  const { pdf, close } = await openPdf(bytes);
  try {
    const numbers = [null, ...plan.sheets.map(({ sheet: s }) => s.number)];
    const links: { page: string | null; to: string | null; x: number; y: number; w: number; h: number }[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      for (const a of await page.getAnnotations()) {
        assert.equal(a.subtype, 'Link');
        assert.equal(a.borderStyle.width, 0, 'no border is drawn');
        assert.equal(a.dest[1].name, 'Fit');
        const [x0, y0, x1, y1] = a.rect;
        links.push({ page: numbers[n - 1], to: numbers[await pdf.getPageIndex(a.dest[0])], x: x0 / MM, y: (page.view[3] - y1) / MM, w: (x1 - x0) / MM, h: (y1 - y0) / MM });
      }
    }
    const first = await pdf.getPage(1);
    const list = (await first.getTextContent()).items.flatMap((i) => ('str' in i && i.str.trim() ? [{ text: i.str, x: i.transform[4] / MM, y: (first.view[3] - i.transform[5]) / MM }] : []));
    return { links, list, svgs: drawn.svgs };
  } finally { await close(); }
}

describe('the links of the issued PDF', () => {
  it('open the sheet of every row of the drawing list, and of every mark\'s reference', async () => {
    const { links, svgs } = await issued();
    const rows = links.filter((l) => l.page === null);
    assert.deepEqual(rows.map((l) => l.to), ['A-101', 'A-201', 'A-202', 'A-301', 'A-901']);
    for (const [i, r] of rows.entries()) assert.ok(Math.abs(r.y - (64 + i * 7)) < 0.1 && Math.abs(r.h - 7) < 0.1, `row ${i} at ${r.y}`);
    const marks = links.filter((l) => l.page !== null);
    assert.deepEqual([...new Set(marks.map((l) => l.page))], ['A-101'], 'only the plan carries marks');
    // The section's letter stands at both ends of its line; the text a person typed is no mark.
    assert.deepEqual(marks.map((l) => l.to).sort(), ['A-201', 'A-202', 'A-301', 'A-301', 'A-901']);
    // Each box holds the point its text is anchored at; the west elevation's label reads up the page.
    const svg = new DOMParser().parseFromString(svgs.get('s1')!, 'image/svg+xml');
    for (const mark of Array.from(svg.querySelectorAll('[data-names-view]'))) {
      const t = mark.querySelector('text')!, x = Number(t.getAttribute('x')), y = Number(t.getAttribute('y'));
      const to = /[^ /]+$/.exec(t.textContent!)![0];
      assert.ok(marks.some((l) => l.to === to && x > l.x && x < l.x + l.w && y > l.y && y < l.y + l.h), `${t.textContent} at ${x} ${y}`);
    }
    const west = marks.find((l) => l.to === 'A-202')!, south = marks.find((l) => l.to === 'A-201')!;
    assert.ok(west.h > 2 * west.w && south.w > 2 * south.h, JSON.stringify({ west, south }));
  });

  it('sit on the rows of the drawing list when it says the status of the set', async () => {
    useProjectStore.setState({ sheetStatus: 'For tender' });
    const { links, list } = await issued();
    const rows = links.filter((l) => l.page === null);
    assert.equal(rows.length, SHEETS.length);
    for (const l of rows) {
      const inside = list.filter((t) => t.x >= l.x - 0.1 && t.x < l.x + l.w && t.y > l.y && t.y < l.y + l.h).map((t) => t.text);
      assert.deepEqual(inside.slice(0, 2), [l.to, `Sheet ${l.to}`]);
    }
    const status = list.find((t) => t.text === 'Status: For tender');
    assert.ok(status && status.y < Math.min(...rows.map((l) => l.y)), 'the status stands above the rows');
  });

  it('cover every line of a title too long for its column, and the rows below move down', async () => {
    const long = 'Ground floor plan with dimensions, room names and the furniture layout';
    useProjectStore.setState({ sheets: SHEETS.map((s, i) => (i === 1 ? { ...s, name: long } : s)) });
    const { links, list } = await issued();
    const rows = links.filter((l) => l.page === null);
    const words = (l: (typeof rows)[number]) => list.filter((t) => t.x >= 39.9 && t.x < 99 && t.y > l.y && t.y < l.y + l.h).map((t) => t.text);
    assert.ok(words(rows[1]).length > 1, 'the title takes more than one line');
    assert.equal(words(rows[1]).join(' '), long, 'the whole title is written');
    assert.ok(Math.abs(rows[2].y - (rows[1].y + rows[1].h)) < 0.1, 'the next row starts under it');
    assert.deepEqual(words(rows[2]), ['Sheet A-202']);
  });

  it('keep a long title whole at the foot of a page: the row moves to the next one', async () => {
    const long = 'Ground floor plan with dimensions, room names and the furniture layout '.repeat(3).trim();
    // Rows are 7 mm from 69 mm down: the 31st would start at 279 mm.
    useProjectStore.setState({ sheets: Array.from({ length: 31 }, (_, i) => ({ ...SHEETS[0], id: `n${i}`, number: `B-${i + 1}`, name: i === 30 ? long : `Sheet ${i + 1}` })) });
    const { list } = await issued();
    assert.ok(list.some((t) => t.text === 'B-30') && !list.some((t) => t.text === 'B-31'));
    assert.ok(Math.max(...list.map((t) => t.y)) < 281);
  });

  it('leave out a reference whose sheet is not in the issue, and keep the others', async () => {
    const { links } = await issued(['A-301', 'A-901']);
    assert.deepEqual(links.map((l) => l.to).sort(), ['A-101', 'A-201', 'A-201', 'A-202', 'A-202']);
  });

  it('leave out a reference cut off by its viewport', () => {
    const doc = (x: number) => new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg"><clipPath id="c"><rect x="0" y="0" width="50" height="50"/></clipPath><g clip-path="url(#c)"><g data-names-view="sec"><g transform="rotate(0.00 0 0) translate(0 0.00)"><text x="${x}" y="20" font-size="2" text-anchor="middle" textLength="8">1 / A-301</text></g></g></g></svg>`, 'image/svg+xml').documentElement;
    assert.deepEqual(referenceLinks(doc(20), SHEETS).map((l) => l.sheetId), ['s4']);
    assert.deepEqual(referenceLinks(doc(60), SHEETS), []);
  });

  it('are measured in the units of a paper longer than 5080 mm', () => {
    const made: number[][] = [];
    const doc = { link: (...a: unknown[]) => made.push(a.slice(0, 4) as number[]), getNumberOfPages: () => 1 } as unknown as jspdf.jsPDF;
    pageLinks(doc).add([{ sheetId: 's1', box: { x: 4000, y: 400, w: 20, h: 4 } }], { w: 6000, h: 900 });
    assert.deepEqual(made, [[2000, 200, 10, 2]]);
  });
});
