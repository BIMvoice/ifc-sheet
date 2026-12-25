/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** "Annotate the set" on the demo block: its sections had level marks and tags but not one dimension. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless } from '../annotate/headless.js';
import { generateDefaultSet } from '../default-set.js';
import type { DraftEntity } from '../draft-types.js';
import { openModel } from '../headless.js';

const BLOC = fileURLToPath(new URL('../../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const missing = !existsSync(fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url)));

describe.skipIf(missing)('the sections of bloc-p4', () => {
  it('carry their heights beside the building, opposite the level marks, and a second run adds none', async () => {
    const model = await openModel(new Uint8Array(readFileSync(BLOC)));
    const set = generateDefaultSet(model, {})!;
    const sections = set.document.views.filter((v) => v.kind === 'section');
    const viewIds = new Set(sections.map((v) => v.id));
    const { all } = await annotateSetHeadless({ model, set, choices: ALL_CHOICES, viewIds });
    const dims = (id: string) => all.filter((d) => d.viewId === id && d.shape.type === 'dimension');
    const figures = (list: readonly DraftEntity[], string: string) => list.flatMap((d) => (d.shape.type === 'dimension' && String(d.params.dimAll).startsWith(`${string}:`) ? [+Math.abs(d.shape.b.y - d.shape.a.y).toFixed(2)] : []));
    for (const { id, name } of sections) {
      expect(figures(dims(id), 'clear'), name).toEqual([2.65, 0.15, 2.65, 0.15, 2.65, 0.15, 2.65, 0.15, 2.65, 0.15, 1.05]);
      expect(figures(dims(id), 'height'), name).toEqual([15.05]);
      const lines = dims(id).map((d) => (d.shape as { at: { x: number } }).at.x);
      const marks = all.flatMap((d) => (d.viewId === id && d.shape.type === 'level' ? [d.shape.p.x] : []));
      expect(Math.max(...lines), `${name}: strings on one side, level marks on the other`).toBeLessThan(Math.min(...marks));
    }
    // Section A-A cuts a window of each storey on that side: sill 0.15, height 2.25, 0.40 to the next floor.
    expect(figures(dims(sections[0].id), 'sills').slice(0, 6)).toEqual([0.15, 2.25, 0.4, 0.15, 2.25, 0.4]);
    expect(figures(dims(sections[1].id), 'sills')).toEqual([]);

    const again = await annotateSetHeadless({ model, set, choices: ALL_CHOICES, viewIds, existing: all });
    expect(again.all.length).toBe(all.length);
  }, 300_000);
});
