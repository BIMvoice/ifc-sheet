/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): on the Norway set of FZK-Haus each facade's scale bar was drawn across its lower windows, just above the
 * ground line. A view's bar stood in the bottom-left corner of its drawing's box, which on a plan is often paper and on an elevation is
 * the building. Now it stands on its title's line, after the title (`titleScaleBar`), or under the title, never over the drawing.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, norwaySetTemplate } from './index.js';
import { openModel, sheetGraphics, type SheetGraphic } from './headless.js';
import { tableWidthEm } from './text-advance.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found in apps/viewer/src/test/__fixtures__'
  : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus scale bar test: ${missing}`);

const NAMES = { name: 'Norway', plans: 'Floor plans', sections: 'Sections', facades: 'Facades', site: 'Site plan', siteNotes: [] };

describe.skipIf(missing !== null)('a facade\'s scale bar on FZK-Haus stands by its title, not over the building', () => {
  let facades: SheetGraphic;

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(model, { setTemplate: norwaySetTemplate(NAMES), now: 0 });
    if (!set) throw new Error('no set: the model has no extent');
    facades = (await sheetGraphics(set, model)).find((s) => s.name === 'Facades')!;
  }, 300_000);

  it('each facade has its bar below every line its drawing prints, clear of its title', () => {
    expect(facades.viewports).toHaveLength(4);
    for (const { viewId, box } of facades.viewports) {
      const across = (x: number) => x >= box.x - 1e-6 && x <= box.x + box.w + 1e-6;
      const inBox = (p: { x: number; y: number }) => across(p.x) && p.y >= box.y - 1e-6 && p.y <= box.y + box.h + 1e-6;
      const lowest = Math.max(...facades.pens.flatMap((p) => p.runs.flatMap((r) => r.filter(inBox).map((q) => q.y))));
      const labels = facades.texts.filter((t) => t.layer === 'SITE-SYMBOLS' && across(t.at.x));
      expect(labels.some((t) => / m$/.test(t.text)), `${viewId}: its bar's last figure`).toBe(true);
      const solids = facades.symbols.solids.filter((r) => r.every((q) => across(q.x)) && r.some((q) => q.y > box.y + box.h - 30));
      expect(solids.length, `${viewId}: its bar's filled half`).toBeGreaterThan(0);
      // Paper y runs down: the bar and the top of its figures are lower than anything the facade prints.
      for (const r of solids) for (const q of r) expect(q.y, `${viewId}: the bar`).toBeGreaterThan(lowest);
      for (const t of labels) expect(t.at.y - t.size, `${viewId}: "${t.text}"`).toBeGreaterThan(lowest);
      const title = facades.texts.find((t) => t.layer === 'VIEWPORT-LABELS' && !t.bold && /Elevation/.test(t.text) && across(t.at.x))!;
      const titleEnd = title.at.x + tableWidthEm(title.text) * title.size;
      for (const t of labels) expect(t.at.x > titleEnd || t.at.y - t.size > title.at.y, `${viewId}: "${t.text}" clear of "${title.text}"`).toBe(true);
    }
  });
});
