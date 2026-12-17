/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The section lines on the plans of the default set: no plan showed where its sections cut, the elevations had their marks and the
 * sections had a sheet but no line on any plan. On the ground plan of each model the set's Section A carries its cut line as a chain
 * line, thick at both ends, an arrow at each end and its letter and "n / sheet" beside each, and the sheet it names is the one that
 * holds the section. The marks stand clear of the elevation marks, the view title and the plan's dimensions.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { SectionProjectView } from './document.js';
import { openModel, sheetGraphics, type OpenedModel, type SheetGraphic } from './headless.js';
import type { SheetStroke } from './sheet-stroke.js';
import { groundPlan } from './ground-plan.js';
import { viewReference } from './cross-ref/reference.js';
import { REFERENCE_LAYER } from './cross-ref/reference-layer.js';
import { runsPaperBox, textPaperBox, type PaperBox } from './title-clear.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const WASM = here('../../wasm/pkg/ifc-lite_bg.wasm');
const MODELS = [
  { name: 'AC20-FZK-Haus', file: here('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc') },
  { name: 'bloc-p4', file: here('../../../apps/viewer/public/samples/bloc-p4.ifc') },
  // Fetched by `pnpm fixtures`; skipped when absent.
  { name: 'duplex (Revit 2011)', file: here('../../../tests/models/ara3d/duplex.ifc') },
];
const overlap = (a: PaperBox, b: PaperBox): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

for (const { name, file } of MODELS) {
  const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : !existsSync(file) ? `${file} not found: run \`pnpm fixtures\`` : null;
  if (missing) console.warn(`[ifcsheet] skipping the section lines test of ${name}: ${missing}`);
  describe.skipIf(missing !== null)(`the section lines on the ground plan of ${name}`, () => {
    let set: DefaultSet;
    let sheets: SheetGraphic[];
    let ground: SheetGraphic;
    let sections: SectionProjectView[];
    let plans = 0;

    beforeAll(async () => {
      const model: OpenedModel = await openModel(new Uint8Array(readFileSync(file)));
      set = generateDefaultSet(model, {})!;
      sheets = await sheetGraphics(set, model);
      const plan = groundPlan(set.document.views)!;
      const holder = set.document.sheets.find((s) => (s.viewports ?? []).some((vp) => vp.viewId === plan.id))!;
      ground = sheets.find((s) => s.number === holder.number)!;
      plans = (holder.viewports ?? []).filter((vp) => set.document.views.find((v) => v.id === vp.viewId)?.kind === 'plan').length;
      sections = set.document.views.filter((v): v is SectionProjectView => v.kind === 'section');
    }, 600_000);

    it('has sections to mark, each on a sheet', () => {
      expect(sections.length).toBeGreaterThan(0);
      const ids = new Set(set.document.views.map((v) => v.id));
      for (const s of sections) expect(viewReference(s.id, ids, set.document.sheets), s.name).not.toBeNull();
    });

    // The printed marks carry the DXF tags of their pen: the chain line its own line type, the thick ends and the poles their own weights.
    const chains = (): SheetStroke[] => (ground.strokes ?? []).filter((s) => s.dxf?.['data-dxf-own-ltype'] === 'dashdot');
    const weighted = (w: string): SheetStroke[] => (ground.strokes ?? []).filter((s) => s.dxf?.['data-dxf-own-lw'] === w);

    it('draws each section as a chain line across every plan of the sheet, with a thick stretch at each end', () => {
      expect(plans).toBeGreaterThan(0);
      expect(chains(), 'one chain line per section per plan').toHaveLength(sections.length * plans);
      for (const c of chains()) expect(c.dash).toEqual([4, 1, 0.3, 1]);
      const thick = weighted('0.7');
      expect(thick, 'a thick stretch at each end of each line').toHaveLength(2 * sections.length * plans);
      // Each thick stretch starts at an end of a chain line.
      const ends = chains().flatMap((c) => [c.runs[0]![0]!, c.runs[0]![1]!]);
      for (const t of thick) expect(ends.some((e) => Math.hypot(t.runs[0]![0]!.x - e.x, t.runs[0]![0]!.y - e.y) < 0.01), 'a thick stretch at an end').toBe(true);
    });

    it('puts an arrow, the letter and the sheet reference at each end', () => {
      const ids = new Set(set.document.views.map((v) => v.id));
      for (const section of sections) {
        const letter = /(?:Secțiunea|Section)\s+(\S+?)-\1/.exec(section.name)![1]!;
        const ref = viewReference(section.id, ids, set.document.sheets)!;
        const label = `${ref.drawing} / ${ref.sheet}`;
        expect(ground.texts.filter((t) => t.text === letter), `the letter ${letter} at both ends`).toHaveLength(2 * plans);
        expect(ground.texts.filter((t) => t.text === label), `"${label}" at both ends`).toHaveLength(2 * plans);
      }
      // A pole and two barbs at each end of each line.
      expect(weighted('0.35')).toHaveLength(3 * 2 * sections.length * plans);
    });

    it('is written on the reference marks\' layer in the DXF, not on layer 0', () => {
      for (const c of chains()) expect(c.dxf?.['data-dxf-layer']).toBe(REFERENCE_LAYER.name);
      for (const p of weighted('0.35')) expect(p.dxf?.['data-dxf-layer']).toBe(REFERENCE_LAYER.name);
    });

    it('stands clear of the elevation marks', () => {
      const marked = (s: SheetStroke): boolean => s.dxf?.['data-dxf-own-lw'] !== undefined || s.dxf?.['data-dxf-own-ltype'] !== undefined;
      const sectionTexts = sections.flatMap((s) => {
        const ids = new Set(set.document.views.map((v) => v.id));
        const ref = viewReference(s.id, ids, set.document.sheets)!;
        return ground.texts.filter((t) => t.text === `${ref.drawing} / ${ref.sheet}` || t.text === (/(\S+?)-\1/.exec(s.name) ?? [])[1]);
      });
      const heads = [...(ground.strokes ?? []).filter((s) => marked(s) && s.width < 0.5).map((s) => runsPaperBox(s.runs)!), ...sectionTexts.map(textPaperBox)];
      const elevation = [
        ...(ground.strokes ?? []).filter((s) => !marked(s)).map((s) => runsPaperBox(s.runs)!),
        ...ground.texts.filter((t) => /^\d+ \/ A-2\d\d$/.test(t.text)).map(textPaperBox),
      ];
      expect(elevation.length).toBeGreaterThan(0);
      for (const h of heads) expect(elevation.filter((e) => overlap(h, e)), `a section head ${JSON.stringify(h)} meets an elevation mark`).toEqual([]);
    });
  });
}
