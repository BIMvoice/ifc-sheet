/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The layout of the default set on FZK-Haus and bloc-p4 (acceptance review 2026-12-10):
 *  1. a view's title stands directly under its drawing, left-aligned with it, not at the corner of the room the layout made for it
 *     (A-101 of a second large model, 6 sheets, had "1 Plan 00U" far below and left of a small drawing in a large frame);
 *  2. the drawings fill the sheet: on FZK, at least 35% of the drawing area, or the paper is the smallest one the set can be made on;
 *  3. no viewport overlaps another or the title block.
 * Models are read from the repository (FZK-Haus, `apps/viewer/public/samples/bloc-p4.ifc`); the suite skips when the wasm runtime is not built.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { drawingArea, SET_PAPERS, fitsScale } from './drawing-set.js';
import { generateDefaultSet, type DefaultSet } from './index.js';
import { openModel, sheetGraphics, type SheetGraphic } from './headless.js';
import { drawingAreaIn, frameOf, titleBlockRect } from './sheet-frame.js';
import { paperOf } from './viewport-fit.js';
import type { Point2D } from '@ifc-lite/drawing-2d';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));
const FZK = here('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc');
const BLOC = here('../../../apps/viewer/public/samples/bloc-p4.ifc');
/** The Norwegian school of the acceptance set (a second large model, 6 sheets): where the defect was seen, a small drawing in a large frame; fetched by `pnpm fixtures`, skipped when absent. */
const SKOLE = here('../../../tests/models/ara3d/ISSUE_068_ARK_NUS_skolebygg.ifc');
const WASM = here('../../wasm/pkg/ifc-lite_bg.wasm');
const missing = ![FZK, BLOC].every(existsSync) ? 'a model is not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the view title and layout test: ${missing}`);
if (!existsSync(SKOLE)) console.warn('[ifcsheet] skipping the skolebygg case of the view title test: tests/models fixtures missing, run `pnpm fixtures`');

const TITLE_SIZE = 3.5; // the view title's text height (`DEFAULT_SHEET_TYPE.viewTitle`), mm

interface Built { set: DefaultSet; sheets: SheetGraphic[] }
async function build(file: string): Promise<Built> {
  const model = await openModel(new Uint8Array(readFileSync(file)));
  const set = generateDefaultSet(model, { now: Date.UTC(2026, 11, 10) });
  if (!set) throw new Error('no set: the model has no extent');
  return { set, sheets: await sheetGraphics(set, model) };
}

/** Every printed point of a sheet's drawings' linework (cut faces, lines, pens and the symbols among them), paper mm. */
function linework(sheet: SheetGraphic): Point2D[] {
  return [...sheet.cut.flat(), ...sheet.lines.flat(), ...sheet.pens.flatMap((p) => [...p.runs.flat(), ...p.regions.flat(2)])];
}

describe.skipIf(missing !== null)('a view title stands under its own drawing', () => {
  for (const [name, file] of [['FZK-Haus', FZK], ['bloc-p4', BLOC], ['skolebygg', SKOLE]] as const) {
    describe.skipIf(!existsSync(file))(name, () => {
      let built: Built;
      beforeAll(async () => { built = await build(file); }, 600_000);

      it('has the title within 10 mm under the drawing and left with it, on every view of the set', () => {
        let checked = 0;
        for (const sheet of built.sheets) {
          const points = linework(sheet);
          for (const { viewId, box } of sheet.viewports) {
            const view = built.set.document.views.find((v) => v.id === viewId)!;
            const vp = built.set.document.sheets.find((s) => s.id === sheet.sheetId)!.viewports!.find((v) => v.viewId === viewId)!;
            const title = sheet.texts.find((t) => t.layer === 'VIEWPORT-LABELS' && !t.bold && t.text === `${view.name}  1:${vp.scale}`);
            expect(title, `${sheet.number} ${view.name}: a title`).toBeDefined();
            const ring = (sheet.strokes ?? []).filter((s) => s.dxf?.['data-dxf-layer'] === 'VIEWPORT-LABELS').flatMap((s) => s.runs.flat())
              .filter((p) => Math.abs(p.y - title!.at.y) < TITLE_SIZE && p.x < title!.at.x && p.x > title!.at.x - 20);
            const titleTop = title!.at.y - TITLE_SIZE;
            const titleLeft = Math.min(title!.at.x, ...ring.map((p) => p.x));
            // What the view draws: the linework inside its room, and what lies above its title.
            const own = points.filter((p) => p.x >= box.x - 10 && p.x <= box.x + box.w + 10 && p.y >= box.y - 1 && p.y < titleTop - 0.5);
            expect(own.length, `${sheet.number} ${view.name}: a drawing`).toBeGreaterThan(0);
            const lowest = own.reduce((m, p) => Math.max(m, p.y), -Infinity);
            const left = own.reduce((m, p) => Math.min(m, p.x), Infinity);
            const label = `${sheet.number} ${view.name}`;
            expect(titleTop - lowest, `${label}: the title's top under the drawing's lowest line`).toBeLessThanOrEqual(10);
            expect(titleTop - lowest, `${label}: the title clear of the drawing`).toBeGreaterThanOrEqual(-0.5);
            expect(Math.abs(titleLeft - left), `${label}: the title's left against the drawing's`).toBeLessThanOrEqual(2);
            checked++;
          }
        }
        expect(checked).toBeGreaterThanOrEqual(8);
      });

      it('overlaps no other viewport and no title block', () => {
        for (const sheet of built.sheets) {
          const source = built.set.document.sheets.find((s) => s.id === sheet.sheetId)!;
          const tb = titleBlockRect(paperOf(source), frameOf(source));
          const boxes = sheet.viewports.map((v) => v.box);
          const hits = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          boxes.forEach((a, i) => {
            expect(hits(a, tb), `${sheet.number} viewport ${i} and the title block`).toBe(false);
            boxes.slice(i + 1).forEach((b, j) => expect(hits(a, b), `${sheet.number} viewports ${i} and ${i + 1 + j}`).toBe(false));
          });
        }
      });
    });
  }

  describe('FZK-Haus fills its sheets', () => {
    let built: Built;
    beforeAll(async () => { built = await build(FZK); }, 600_000);

    it('has the drawings of the plans sheet cover 35% of the drawing area, or the paper is the smallest the set can be made on', () => {
      const sheet = built.set.document.sheets.find((s) => s.number === 'A-101')!;
      const area = drawingAreaIn(paperOf(sheet), frameOf(sheet));
      const graphic = built.sheets.find((s) => s.number === 'A-101')!;
      const boxes = graphic.viewports.map((v) => v.box);
      const [x0, y0] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
      const [x1, y1] = [Math.max(...boxes.map((b) => b.x + b.w)), Math.max(...boxes.map((b) => b.y + b.h))];
      const covered = ((x1 - x0) * (y1 - y0)) / (area.w * area.h);
      const scale = sheet.viewports![0].scale;
      const sizes = boxes.map((b) => ({ w: (b.w * scale) / 1000, h: (b.h * scale) / 1000 }));
      const smaller = SET_PAPERS.slice(0, SET_PAPERS.findIndex((p) => p === sheet.paper)).filter((p) => fitsScale(sizes, drawingArea(p), scale));
      expect(covered >= 0.35 || smaller.length === 0, `covers ${(covered * 100).toFixed(0)}% on ${sheet.paper}; smaller papers that hold it: ${smaller.join(', ') || 'none'}`).toBe(true);
    });

    it('centres each sheet\'s block of drawings and titles in the drawing area, not at its top', () => {
      for (const sheet of built.set.document.sheets) {
        const area = drawingArea(sheet);
        const graphic = built.sheets.find((s) => s.sheetId === sheet.id)!;
        const top = Math.min(...graphic.viewports.map((v) => v.box.y));
        const bottom = Math.max(...graphic.viewports.map((v) => v.box.y + v.box.h)) + 12; // the room under a drawing for its title
        expect(top - area.y, `${sheet.number}: room above`).toBeCloseTo(area.y + area.h - bottom, 0);
      }
    });
  });
});
