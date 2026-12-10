/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The elevation marks of the ground plan ("1 / A-201" and its triangle) stood over the dimension chains of an annotated plan: the figure
 * of a chain, its lines and ticks, because the placement kept clear of the plan's lines, texts and axes but not of its dimensions. On FZK
 * and bloc-p4, annotated as `ifcsheet build --annotate` does, no mark's triangle or text meets a figure, a dimension line, an extension
 * line or a tick of the plan it stands on, and all of it is inside the sheet's frame.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHOICES } from './annotate/choices.js';
import { annotateSetHeadless, annotationsOf, type HeadlessAnnotateResult } from './annotate/headless.js';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import { openModel, sheetGraphics, type OpenedModel, type SheetGraphic } from './headless.js';
import { paperSigns, viewportRoom } from './viewport-room.js';
import { viewportAnnotations } from './sheet-annotations.js';
import { printedPaperBoxes, runsPaperBox, textPaperBox, type PaperBox } from './title-clear.js';
import { generateViewDrawings } from './view-drawings.js';

const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const MODELS = [
  { name: 'AC20-FZK-Haus', file: fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)) },
  { name: 'bloc-p4', file: fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url)) },
];
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the elevation marks test: ${missing}`);

type Pt = { x: number; y: number };
/** Whether the segment `a`-`b` passes through `box` (Liang-Barsky). */
function segmentMeetsBox(a: Pt, b: Pt, box: PaperBox): boolean {
  let [t0, t1] = [0, 1];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  for (const [p, q] of [[-dx, a.x - box.x0], [dx, box.x1 - a.x], [-dy, a.y - box.y0], [dy, box.y1 - a.y]] as const) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; t0 = Math.max(t0, r); } else { if (r < t0) return false; t1 = Math.min(t1, r); }
  }
  return true;
}
const meets = (stroke: { runs: readonly (readonly Pt[])[] }, box: PaperBox): boolean =>
  stroke.runs.some((run) => run.some((p, i) => segmentMeetsBox(p, run[i + 1] ?? p, box)));
const inside = (b: PaperBox, f: PaperBox): boolean => b.x0 >= f.x0 && b.x1 <= f.x1 && b.y0 >= f.y0 && b.y1 <= f.y1;

describe.skipIf(missing !== null)('the elevation marks stand clear of the dimensions of an annotated ground plan', () => {
  for (const { name, file } of MODELS) {
    describe(name, () => {
      let model: OpenedModel;
      let set: DefaultSet;
      let done: HeadlessAnnotateResult;
      let printed: SheetGraphic;
      let marks: { strokes: { runs: readonly (readonly Pt[])[] }[]; texts: { at: Pt; text: string; size: number; align?: 'left' | 'center' | 'right'; angle?: number }[] };
      let dimensions: typeof marks;

      beforeAll(async () => {
        model = await openModel(new Uint8Array(readFileSync(file)));
        set = generateDefaultSet(model, {})!;
        done = await annotateSetHeadless({ model, set, choices: ALL_CHOICES });
        const annotations = annotationsOf(done.all, 'en');
        const document = { ...set.document, sheets: done.sheets };
        printed = (await sheetGraphics({ ...set, document }, model, { annotations })).find((s) => s.number === 'A-101')!;
        // What the sheet prints of the drafts alone, and of the dimensions alone, by the sheet's own layout; what else it prints on the
        // annotation layer of its viewports is the marks, the cross-references it makes (`sheet-cross-refs.ts`).
        const sheet = done.sheets.find((s) => s.number === 'A-101')!;
        const drawings = await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent!);
        const draftedStrokes = new Set<string>(), dimensionPrints: typeof marks = { strokes: [], texts: [] };
        for (const vp of sheet.viewports!) {
          const view = document.views.find((w) => w.id === vp.viewId)!;
          const drawing = drawings.get(vp.viewId)!;
          const { at } = viewportRoom(vp, view, drawing, model.extent, annotations);
          const place = { view, vp, at: at!, frame: paperSigns(drawing.config.plane.axis), box: null, plane: drawing.config.plane };
          for (const s of viewportAnnotations(place, annotations).strokes) draftedStrokes.add(JSON.stringify(s.runs));
          const dims = viewportAnnotations(place, { ...annotations, drafts: done.all.filter((d) => d.viewId === vp.viewId && d.shape.type === 'dimension') });
          dimensionPrints.strokes.push(...dims.strokes);
          dimensionPrints.texts.push(...dims.texts);
        }
        // The three lines of each mark's triangle; the ring of a drawing's number under its title is no mark.
        marks = { strokes: (printed.strokes ?? []).filter((s) => !draftedStrokes.has(JSON.stringify(s.runs)) && !s.dxf?.['data-dxf-own-lw'] && !s.dxf?.['data-dxf-own-ltype'] && s.runs.every((r) => r.length === 2)), texts: printed.texts.filter((t) => /^\d+ \/ A-2\d\d$/.test(t.text)) };
        dimensions = dimensionPrints;
      }, 600_000);

      it('prints the four marks the set names, with their triangles, and the dimensions beside them', () => {
        expect(marks.texts.map((t) => t.text).sort()).toEqual(['1 / A-201', '1 / A-202', '2 / A-201', '2 / A-202']);
        expect(marks.strokes).toHaveLength(4 * 3);
        expect(dimensions.texts.length).toBeGreaterThan(20);
      });

      it('no mark text or triangle meets a figure, a dimension line, an extension line or a tick', () => {
        const figures = dimensions.texts.map(textPaperBox);
        const markBoxes = [...marks.texts.map(textPaperBox), ...marks.strokes.map((s) => runsPaperBox(s.runs)!)];
        expect(markBoxes).toHaveLength(4 * 4);
        for (const box of markBoxes) {
          expect(figures.filter((f) => f.x0 < box.x1 && f.x1 > box.x0 && f.y0 < box.y1 && f.y1 > box.y0), `figure under ${JSON.stringify(box)}`).toEqual([]);
          expect(dimensions.strokes.filter((s) => meets(s, box)).length, `a dimension line, extension line or tick meets ${JSON.stringify(box)}`).toBe(0);
        }
      });

      it('and all of it is inside the frame of the sheet', () => {
        const [frame] = printed.frame;
        const f = { x0: Math.min(...frame.map((p) => p.x)), x1: Math.max(...frame.map((p) => p.x)), y0: Math.min(...frame.map((p) => p.y)), y1: Math.max(...frame.map((p) => p.y)) };
        for (const box of printedPaperBoxes(marks)) expect(inside(box, f), JSON.stringify(box)).toBe(true);
      });
    });
  }
});
