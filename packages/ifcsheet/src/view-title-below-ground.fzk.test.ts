/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): an elevation's title stood on the dashed lines under its ground line. A facade's foundation and
 * basement are drawn hidden (dashed) below the ground, and the title, placed under what the drawing prints since #1064, was placed
 * under the visible lines only, so on every model with a foundation it was crossed by them (FZK, bloc, duplex, HouseZ, rvt01, C20,
 * BIMcollab, schependomlaan, skolebygg). A dashed line is printed too: the title stands under it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet } from './index.js';
import { openModel, sheetGraphics, type SheetGraphic } from './headless.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found in apps/viewer/src/test/__fixtures__'
  : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus elevation title test: ${missing}`);

describe.skipIf(missing !== null)('an elevation\'s title on FZK-Haus stands under its dashed foundation, not on it', () => {
  let sheets: SheetGraphic[];

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(model, { now: Date.UTC(2026, 11, 16) });
    if (!set) throw new Error('no set: the model has no extent');
    sheets = await sheetGraphics(set, model);
  }, 300_000);

  for (const number of ['A-201', 'A-202']) {
    it(`${number}: each title's text is below every line its drawing prints, dashed ones too`, () => {
      const sheet = sheets.find((s) => s.number === number)!;
      expect(sheet.viewports).toHaveLength(2);
      for (const { viewId, box } of sheet.viewports) {
        const inBox = (p: { x: number; y: number }) => p.x >= box.x - 1e-6 && p.x <= box.x + box.w + 1e-6 && p.y >= box.y - 1e-6 && p.y <= box.y + box.h + 1e-6;
        const dashed = sheet.pens.filter((p) => p.dash && p.runs.some((r) => r.some(inBox)));
        expect(dashed.length, `${viewId}: the foundation is drawn dashed`).toBeGreaterThan(0);
        const lowest = Math.max(...sheet.pens.flatMap((p) => p.runs.flatMap((r) => r.filter(inBox).map((q) => q.y))));
        const title = sheet.texts.find((t) => t.layer === 'VIEWPORT-LABELS' && !t.bold && /Elevation/.test(t.text) && t.at.x >= box.x - 1e-6 && t.at.x <= box.x + box.w);
        expect(title, `${viewId}: its title`).toBeDefined();
        // Paper y runs down: the top of the title's letters is its baseline less its height.
        expect(title!.at.y - title!.size, `${viewId} "${title!.text}"`).toBeGreaterThan(lowest);
      }
    });
  }
});
