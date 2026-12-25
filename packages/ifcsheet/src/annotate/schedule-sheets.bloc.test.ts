/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The door and window schedule "Annotate the set" adds to bloc-p4: it lists every mark the plans carry, and counts them as the plans do. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateDefaultSet } from '../default-set.js';
import type { ProjectSheet } from '../document.js';
import { openModel } from '../headless.js';
import type { SchedulePrim } from '../schedule-prim.js';
import { MARK_TYPE_ID } from '../tagall/types.js';
import { ALL_CHOICES } from './choices.js';
import { annotateSetHeadless } from './headless.js';
import { annotatedScheduleSheets } from './schedule-sheets.js';

const BLOC = fileURLToPath(new URL('../../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the schedule sheet test: ${missing}`);

describe.skipIf(missing !== null)('the door and window schedule of the annotated bloc-p4', () => {
  it('stands on A-601 and gives every mark of the plans with the number of times they show it', async () => {
    const model = await openModel(new Uint8Array(readFileSync(BLOC)));
    const set = generateDefaultSet(model, {})!;
    const done = await annotateSetHeadless({ model, set, choices: ALL_CHOICES });
    const added = (await annotatedScheduleSheets({ model, modelName: 'bloc-p4.ifc', sheets: done.sheets, language: 'en', format: 'en' }))!;
    expect(added.sheets.map((s) => [s.number, s.name])).toEqual([['A-601', 'Door and window schedule']]);

    const [sheet] = added.sheets as [ProjectSheet], vp = sheet.viewports![0];
    const page = added.schedules.pages!.get(vp.viewId)!({ sheets: added.sheets, sheet, vp });
    const texts = page.prims.filter((p): p is Extract<SchedulePrim, { text: string }> => 'text' in p);
    const onPlans = new Map<string, number>();
    const plans = new Set(set.document.views.filter((v) => v.kind === 'plan').map((v) => v.id));
    for (const d of done.all) if (plans.has(d.viewId) && d.params.atype === MARK_TYPE_ID && d.shape.type === 'text') onPlans.set(d.shape.text, (onPlans.get(d.shape.text) ?? 0) + 1);
    expect([...onPlans.keys()].sort()).toEqual(['D1', 'D2', 'D3', 'W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7']);

    // The Total cell under a mark: on the row of the band's "Total", the text nearest the mark's column.
    const totals = texts.filter((t) => t.text === 'Total');
    for (const [mark, count] of onPlans) {
      const head = texts.find((t) => t.text === mark)!;
      expect(head, mark).toBeDefined();
      const row = totals.filter((t) => t.y > head.y).sort((a, b) => a.y - b.y)[0];
      const cell = texts.filter((t) => t !== row && Math.abs(t.y - row.y) < 0.5).sort((a, b) => Math.abs(a.x - head.x) - Math.abs(b.x - head.x))[0];
      expect([mark, cell.text]).toEqual([mark, String(count)]);
    }
  }, 120_000);
});
