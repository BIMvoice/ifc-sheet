/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The line merge of FZK-Haus's drawings worked out as a worker does (the pens worker's change): each view's lines packed, the
 * arrays handed over, the plan handed back and applied, against the merge on the page. Every plan, section and elevation of the
 * default set, so real copies, real partial overlaps and real curve facets go through the packed arrays.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { generateDefaultSet, type DefaultSet } from './index.js';
import { generateViewDrawings, openModel } from './headless.js';
import { packedLines, withPlan, withoutOverlaps } from './line-overlap.js';
import { buffersOf, overlapPlan } from './line-overlap-plan.js';
import { viewStyler, type StyleItem } from './view-style.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus merge plan test: ${missing}`);

describe.skipIf(missing !== null)('the line merge of AC20-FZK-Haus from packed numbers (pens worker)', () => {
  let set: DefaultSet;
  let drawings: Map<string, Drawing2D>;

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(model, { now: Date.UTC(2026, 11, 22) });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
    drawings = await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent!);
  }, 300_000);

  it('gives every view the lines the merge on the page gives, to the last bit', () => {
    const styler = viewStyler({ graphics: undefined });
    let views = 0, gaveUp = 0;
    for (const view of set.document.views) {
      const drawing = drawings.get(view.id);
      if (!drawing?.lines.length) continue;
      const lines = (drawing.lines as readonly StyleItem[]).map((item) => ({ item, style: styler.line(item) }));
      const direct = withoutOverlaps(lines);
      const packed = packedLines(lines);
      const received = structuredClone(packed, { transfer: buffersOf(packed) });
      const plan = overlapPlan(received);
      const back = structuredClone(plan, { transfer: buffersOf(plan) });
      expect(withPlan(lines, back), view.name).toEqual(direct);
      views++;
      gaveUp += back.changed.length;
    }
    expect(views).toBeGreaterThan(5);
    // FZK's drawings hold hundreds of copies of one segment: the plans were not empty ones.
    expect(gaveUp).toBeGreaterThan(100);
  });
});
