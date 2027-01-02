/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A set whose annotation is larger than its paper, on bloc-p4 through `ifcsheet build --annotate`: the dimension chains of two plans at
 * 1:100 need 613 mm side by side and A2 has 574, so they printed over each other and at the frame. The layout, which chose A2 by the
 * building alone, chooses again with the annotation counted: the plans are on A1, at the same scale, with the same numbers and marks.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ALL_CHOICES } from './annotate/choices.js';
import { annotateSetHeadless, annotationsOf, type HeadlessAnnotateResult } from './annotate/headless.js';
import { EXIT, run } from './cli.js';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import { openModel, type OpenedModel, type SheetGraphic } from './headless.js';
import { captureSetTemplate } from './set-template.js';
import { printedPaperBoxes, type PaperBox } from './title-clear.js';
import { generateViewDrawings } from './view-drawings.js';
import { viewportRoom } from './viewport-room.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const BLOC = fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the annotation paper test: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'annotation-paper-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const overlap = (a: PaperBox, b: PaperBox): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.01;
const PLANS = ['A-101', 'A-102', 'A-103'];
const A1 = { w: 841, h: 594 };
const A2 = { w: 594, h: 420 };
/** A reference mark's figure: "1 / A-201". */
const MARK = /^(\d+) \/ (A-\d+)$/;
// @source-text-assertion-ok reads the texts the sheet prints, not source text
const marksOf = (s: SheetGraphic): string[] => s.texts.flatMap((t) => (MARK.test(t.text) ? [t.text] : [])).sort();

describe.skipIf(missing !== null)('annotation larger than the paper on bloc-p4', () => {
  const said: string[] = [];
  let plain: SheetGraphic[];
  let sheets: SheetGraphic[];
  let model: OpenedModel;
  let set: DefaultSet;
  let done: HeadlessAnnotateResult;
  const sheet = (number: string) => sheets.find((s) => s.number === number)!;
  const annotate = (over: Partial<DefaultSet>, existing?: HeadlessAnnotateResult['all']) =>
    annotateSetHeadless({ model, set: { ...set, ...over }, choices: ALL_CHOICES, ...(existing ? { existing } : {}) });

  beforeAll(async () => {
    const build = async (name: string, ...more: string[]): Promise<SheetGraphic[]> => {
      said.length = 0;
      const code = await run(['build', BLOC, '--out', join(dir, `${name}.pdf`), '--dxf', join(dir, name), ...more], { stdout: () => undefined, stderr: (t) => void said.push(t) });
      expect(code, said.join('')).toBe(EXIT.ok);
      return printed.sheets;
    };
    plain = await build('plain');
    // The set's own sheets: the annotated build prints the door and window schedule after them (`joinery-schedule-sheet.ts`).
    const annotated = await build('annotated', '--annotate');
    expect(annotated.map((s) => s.number)).toEqual([...plain.map((s) => s.number), 'A-601']);
    sheets = annotated.slice(0, -1);
    model = await openModel(new Uint8Array(readFileSync(BLOC)));
    set = generateDefaultSet(model, {})!;
    done = await annotate({});
  }, 600_000);

  it('the plans are on A1, the other sheets keep A2, and the run says so', () => {
    expect(plain.map((s) => s.paper)).toEqual(plain.map(() => A2));
    // @source-text-assertion-ok the papers of the printed sheets, not source text
    expect(sheets.map((s) => [s.number, s.paper])).toEqual(plain.map((s) => [s.number, PLANS.includes(s.number) ? A1 : A2]));
    expect(done.tight).toEqual([]);
    expect(done.papers).toEqual([{ sheets: PLANS, from: 'A2', to: 'A1', tight: expect.objectContaining({ sheet: 'A-102', direction: 'across' }) }]);
    // The section marks on the plans (#1060) lift their heads past the dimension chains, so A-102 is now the widest annotated sheet.
    expect(said.join('')).toContain('A-101, A-102, A-103: on A1, not A2: the annotation of A-102 needs 651 mm across and the drawing area of A2 has 574 mm; the scale is kept.');
    expect(done.sheets.flatMap((s) => s.viewports!.map((v) => v.scale))).toEqual(set.document.sheets.flatMap((s) => s.viewports!.map((v) => v.scale)));
  });

  it.each(PLANS)('%s prints nothing of one plan over the other, and all of it inside the frame', (number) => {
    const s = sheet(number);
    const [frame] = s.frame;
    const [x0, x1, y0, y1] = [Math.min(...frame.map((p) => p.x)), Math.max(...frame.map((p) => p.x)), Math.min(...frame.map((p) => p.y)), Math.max(...frame.map((p) => p.y))];
    const all = printedPaperBoxes({ strokes: s.strokes ?? [], texts: s.texts });
    expect(all.length).toBeGreaterThan(200);
    for (const b of all) expect(b.x0 >= x0 && b.x1 <= x1 && b.y0 >= y0 && b.y1 <= y1, JSON.stringify(b)).toBe(true);
    const [a, b] = s.viewports.map((v) => v.box);
    if (!b) return;
    // Between the two plans the sheet has a strip from top to bottom with nothing printed on it: no annotation reaches over to the neighbour.
    const middle = (a.x + a.w + b.x) / 2;
    const near = all.filter((box) => box.x0 < b.x && box.x1 > a.x + a.w && box.y0 < a.y + a.h + 60);
    expect(near.length).toBeGreaterThan(10);
    expect(near.filter((box) => box.x0 < middle + 2.5 && box.x1 > middle - 2.5)).toEqual([]);
  });

  it('the annotation of a drawing is clear of the drawing beside it and of its annotation, on every sheet', async () => {
    const drawings = await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent!);
    for (const s of done.sheets) {
      const rooms = s.viewports!.map((vp) => {
        const r = viewportRoom(vp, set.document.views.find((v) => v.id === vp.viewId), drawings.get(vp.viewId), model.extent, annotationsOf(done.all, 'en'));
        return { noted: r.notedBox!, box: { x0: r.box!.x, y0: r.box!.y, x1: r.box!.x + r.box!.w, y1: r.box!.y + r.box!.h } };
      });
      if (rooms.length < 2) continue;
      for (const [a, b] of [[0, 1], [1, 0]]) {
        expect(overlap(rooms[a].noted, rooms[b].box), `${s.number}: annotation of ${a} over drawing ${b}`).toBe(false);
        expect(overlap(rooms[a].noted, rooms[b].noted), `${s.number}: annotation of ${a} over that of ${b}`).toBe(false);
      }
    }
  }, 120_000);

  it('the numbers, the names, the drawings and the reference marks are those of the set without annotation', () => {
    const register = (of: SheetGraphic[]) => of.map((s) => [s.number, s.name, s.viewports.length]);
    expect(register(sheets)).toEqual(register(plain));
    expect(sheets.map(marksOf)).toEqual(plain.map(marksOf));
    // Every mark names a drawing that is in the set, on the sheet it names.
    // The elevation marks, and each end of the two section lines on each of the sheet's two plans (#1060).
    expect(marksOf(sheet('A-101'))).toEqual(['1 / A-201', '1 / A-202', ...Array(4).fill('1 / A-301'), '2 / A-201', '2 / A-202', ...Array(4).fill('2 / A-301')]);
    for (const text of sheets.flatMap(marksOf)) {
      const [, drawing, number] = MARK.exec(text)!;
      expect(sheet(number).viewports.length, text).toBeGreaterThanOrEqual(Number(drawing));
    }
    const pages = (name: string) => readFileSync(join(dir, `${name}.pdf`), 'latin1').split(/\/Type\s*\/Page\b/).length - 1;
    expect(pages('annotated')).toBe(pages('plain') + 1);
    // @source-text-assertion-ok the names of the DXF files written, not source text
    const files = (name: string) => readdirSync(join(dir, name)).filter((f) => !f.startsWith('A-601')).sort();
    expect(files('annotated')).toEqual(files('plain'));
  });

  it('a second run changes nothing, and tags first with dimensions after end as one run does', async () => {
    const document = { ...set.document, sheets: done.sheets };
    const again = await annotate({ document }, done.all);
    expect(again.sheets).toEqual(done.sheets);
    expect(again.papers).toEqual([]);
    const tags = await annotateSetHeadless({ model, set, choices: { ...ALL_CHOICES, plan: ['tagall'] } });
    expect(tags.papers).toEqual([]);
    const rest = await annotate({ document: { ...set.document, sheets: tags.sheets } }, tags.all);
    const places = (r: HeadlessAnnotateResult) => r.sheets.map((s) => [s.paper, s.viewports!.map((v) => [v.x.toFixed(1), v.y.toFixed(1)])]);
    expect(places(rest)).toEqual(places(done));
  }, 600_000);

  it('a paper somebody chose is kept: the plan that does not fit goes on a next sheet of the series, and a sheet arranged by hand is not touched', async () => {
    const project = await annotate({ paperChosen: undefined });
    expect(new Set(project.sheets.map((s) => s.paper))).toEqual(new Set(set.document.sheets.map((s) => s.paper)));
    expect([project.tight, project.papers]).toEqual([[], []]);
    expect(project.continued).toEqual([
      { sheet: 'A-101', on: ['A-104'], tight: expect.objectContaining({ direction: 'across' }) }, { sheet: 'A-102', on: ['A-105'], tight: expect.objectContaining({ direction: 'across' }) },
    ]);
    // Every drawing is printed once, at its scale, and the plans' sheets stand together.
    const numbers = set.document.sheets.map((s) => s.number), plans = PLANS.length;
    expect(numbers.slice(0, plans)).toEqual(PLANS);
    expect(project.sheets.map((s) => s.number)).toEqual([...numbers.slice(0, plans), 'A-104', 'A-105', ...numbers.slice(plans)]);
    const shown = (sheets: typeof project.sheets) => sheets.flatMap((s) => s.viewports!.map((v) => `${v.viewId} ${v.scale}`)).sort();
    expect(shown(project.sheets)).toEqual(shown(set.document.sheets));
    const again = await annotate({ paperChosen: undefined, document: { ...set.document, sheets: project.sheets } }, project.all);
    expect([again.sheets, again.continued]).toEqual([project.sheets, []]);
    // A book's, a permit's and a template's sheets are what their rules say: the run tells that they are tight.
    const ruled = await annotateSetHeadless({ model, set: { ...set, paperChosen: undefined }, choices: ALL_CHOICES, keepSheets: true });
    expect(ruled.sheets.map((s) => s.number)).toEqual(numbers);
    expect(ruled.tight.map((t) => t.sheet)).toEqual(['A-101', 'A-102']);
    const template = captureSetTemplate({ name: 'Office', sheets: set.document.sheets, views: set.document.views });
    expect(generateDefaultSet(model, { setTemplate: template })!.paperChosen).toBeUndefined();
    const arranged = { ...set.document, sheets: set.document.sheets.map((s) => (s.number === 'A-101' ? { ...s, viewports: s.viewports!.map((v) => ({ ...v, y: v.y + 7 })) } : s)) };
    const kept = await annotate({ document: arranged });
    expect(kept.sheets.find((s) => s.number === 'A-101')).toBe(arranged.sheets.find((s) => s.number === 'A-101'));
    expect(kept.papers.map((p) => p.sheets)).toEqual([['A-102', 'A-103']]);
  }, 600_000);
});
