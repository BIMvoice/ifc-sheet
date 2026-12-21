/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The annotation "Annotate the set" places beside the building prints whole, on AC20-FZK-Haus through `ifcsheet build --annotate`:
 * the level marks stood outside the room the layout made for their view, and the sheet dropped their figures and the lines of the
 * outer dimension chains while it drew the triangles and ticks. The drawings of a sheet stand apart by what their annotation measures.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ALL_CHOICES } from './annotate/choices.js';
import { annotateSetHeadless, annotationsOf, type HeadlessAnnotateResult } from './annotate/headless.js';
import { EXIT, run } from './cli.js';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import { openModel, type OpenedModel, type SheetGraphic } from './headless.js';
import { textPaperBox, type PaperBox } from './title-clear.js';
import { generateViewDrawings } from './view-drawings.js';
import { viewportRoom } from './viewport-room.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the annotation room test: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'annotation-room-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const overlap = (a: PaperBox, b: PaperBox): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.01;
// A level mark prints its figure, and the name of its storey after it (#979).
const LEVEL = /^[±+-]\d+\.\d\d( .+)?$/;

describe.skipIf(missing !== null)('annotation beside the building on AC20-FZK-Haus', () => {
  let sheets: SheetGraphic[];
  let model: OpenedModel;
  let set: DefaultSet;
  let done: HeadlessAnnotateResult;
  const sheet = (number: string) => sheets.find((s) => s.number === number)!;

  beforeAll(async () => {
    const err: string[] = [];
    const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), '--annotate'], { stdout: () => undefined, stderr: (t) => void err.push(t) });
    expect(code, err.join('')).toBe(EXIT.ok);
    sheets = printed.sheets;
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    set = generateDefaultSet(model, {})!;
    done = await annotateSetHeadless({ model, set, choices: ALL_CHOICES });
  }, 300_000);

  // The storeys of the model (0.00 and 2.70) and the top of what each view shows; B-B cuts the roof below its ridge.
  it.each([
    ['A-201', ['+2.70', '+2.70', '+6.32', '+6.32', '±0.00', '±0.00']],
    ['A-202', ['+2.70', '+2.70', '+6.32', '+6.32', '±0.00', '±0.00']],
    ['A-301', ['+2.70', '+2.70', '+4.68', '+6.32', '±0.00', '±0.00']],
  ])('%s prints every level figure, inside the frame and over no drawing, and the DXF holds them', (number, figures) => {
    const s = sheet(number);
    // @source-text-assertion-ok reads the texts the sheet prints, not source text
    const texts = s.texts.filter((t) => LEVEL.test(t.text));
    expect(texts.map((t) => t.text.split(' ')[0]).sort()).toEqual(figures);
    const [frame] = s.frame;
    const [x0, x1] = [Math.min(...frame.map((p) => p.x)), Math.max(...frame.map((p) => p.x))];
    for (const t of texts) {
      const box = textPaperBox(t);
      expect(box.x0 >= x0 && box.x1 <= x1, `${t.text} at ${box.x0.toFixed(1)}..${box.x1.toFixed(1)}`).toBe(true);
      const over = s.viewports.filter((v) => overlap(box, { x0: v.box.x, y0: v.box.y, x1: v.box.x + v.box.w, y1: v.box.y + v.box.h }));
      expect(over.map((v) => v.viewId), `${t.text} over a drawing`).toEqual([]);
    }
    const dxf = readFileSync(join(dir, 'dxf', `${number}.dxf`), 'latin1');
    // Counted where the drawing stands, ENTITIES: each figure is its mark's LEVEL attribute there; its block holds the definition.
    const lines = dxf.split(/\r?\n/);
    const entities = lines.slice(lines.findIndex((v, i) => v.trim() === 'ENTITIES' && lines[i - 1]?.trim() === '2')).join('\n');
    for (const f of new Set(figures)) expect(entities.split(f).length - 1, `${f} in the DXF`).toBe(figures.filter((x) => x === f).length);
  });

  it('a tick of a dimension stands on its line, and every dimension has its figure', () => {
    const { strokes = [], texts } = sheet('A-101');
    // A dimension is a stroke of its lines (0.1875) and one of its ticks (0.375), in that order.
    const ticks = strokes.flatMap((s, i) => (s.width === 0.375 && !s.fill ? [{ s, lines: strokes[i - 1] }] : []));
    expect(ticks.length).toBeGreaterThan(70);
    const orphans = ticks.flatMap(({ s, lines }) => s.runs.filter((r) => {
      const c = { x: (r[0].x + r[r.length - 1].x) / 2, y: (r[0].y + r[r.length - 1].y) / 2 };
      return !lines || lines.width !== 0.1875 || !lines.runs.some((run) => run.some((b, k) => {
        if (k === 0) return false;
        const a = run[k - 1], [dx, dy] = [b.x - a.x, b.y - a.y], l2 = dx * dx + dy * dy;
        const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / l2));
        return Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y) < 0.05;
      }));
    }));
    expect(orphans.length).toBe(0);
    // The figures of the dimensions: every other text on the plans is a tag, a reference mark or a title.
    // @source-text-assertion-ok reads the texts the sheet prints, not source text
    expect(texts.filter((t) => /^\d+\.\d\d$/.test(t.text)).length).toBe(ticks.length);
  });

  it('the annotation of a drawing is clear of the drawing beside it and of its annotation, at the same scale', async () => {
    const drawings = await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent!);
    expect(done.tight).toEqual([]);
    for (const [i, s] of done.sheets.entries()) {
      const rooms = s.viewports!.map((vp) => {
        const r = viewportRoom(vp, set.document.views.find((v) => v.id === vp.viewId), drawings.get(vp.viewId), model.extent, annotationsOf(done.all, 'en'));
        return { noted: r.notedBox!, box: { x0: r.box!.x, y0: r.box!.y, x1: r.box!.x + r.box!.w, y1: r.box!.y + r.box!.h } };
      });
      for (const [a, b] of [[0, 1], [1, 0]]) {
        expect(overlap(rooms[a].noted, rooms[b].box), `${s.number}: annotation of ${a} over drawing ${b}`).toBe(false);
        expect(overlap(rooms[a].noted, rooms[b].noted), `${s.number}: annotation of ${a} over that of ${b}`).toBe(false);
      }
      const before = set.document.sheets[i].viewports!;
      expect(s.viewports!.map((v) => v.scale)).toEqual(before.map((v) => v.scale));
    }
  }, 120_000);

  it('leaves a sheet a person arranged where it is, and a second run moves nothing', async () => {
    const doc = set.document;
    const arranged = { ...doc, sheets: doc.sheets.map((s) => ({ ...s, viewports: s.viewports!.map((v) => ({ ...v, y: v.y + 7 })) })) };
    const kept = await annotateSetHeadless({ model, set: { ...set, document: arranged }, choices: ALL_CHOICES });
    expect(kept.sheets).toEqual(arranged.sheets);
    const again = await annotateSetHeadless({ model, set: { ...set, document: { ...doc, sheets: done.sheets } }, choices: ALL_CHOICES, existing: done.all });
    expect(again.sheets).toEqual(done.sheets);
    // The tags of the plans first, their dimensions after: the plans end where one run puts them, moved twice.
    const tags = await annotateSetHeadless({ model, set, choices: { ...ALL_CHOICES, plan: ['tagall'] } });
    const rest = await annotateSetHeadless({ model, set: { ...set, document: { ...doc, sheets: tags.sheets } }, choices: ALL_CHOICES, existing: tags.all });
    const places = (r: HeadlessAnnotateResult) => r.sheets.map((s) => s.viewports!.map((v) => [v.x.toFixed(1), v.y.toFixed(1)]));
    expect(rest.summary.added).toBeGreaterThan(50);
    expect(places(rest)).toEqual(places(done));
  }, 300_000);
});
