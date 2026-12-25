/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Plaster modelled as walls of its own, and balcony recesses on one line: what the strings round the building measure. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateDefaultSet } from '../default-set.js';
import { formatDimension } from '../draft-look.js';
import { generateViewDrawings, openModel } from '../headless.js';
import { splitCoats } from './coats.js';
import { planParts } from './parts.js';
import { planDimensions } from './plan.js';
import type { PlannedString } from './types.js';

const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });
const wall = box(0, 0, 5, 0.25);

describe('the finishes among the walls', () => {
  it.each([
    ['a coat on the wall', box(0, 0.25, 5, 0.275), 1],
    ['a coat 50 mm clear of it', box(0, 0.3, 5, 0.325), 1],
    ['a piece of a coat between two windows', box(2, -0.025, 2.4, 0), 1],
    ['a thin partition on its own', box(0, 1, 5, 1.05), 0],
    ['a partition of 100 mm beside it', box(0, 0.25, 5, 0.35), 0],
    ['a thin wall that stops against it', box(2, 0.25, 2.05, 3), 0],
  ])('%s', (_, piece, coats) => {
    expect(splitCoats([wall, piece])).toEqual(coats ? { bare: [wall], coats: [piece] } : { bare: [wall, piece], coats: [] });
  });
});

const BLOC = fileURLToPath(new URL('../../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const missing = !existsSync(fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url)));

describe.skipIf(missing)('the strings round every plan of bloc-p4', () => {
  it('measure walls and openings and not their plaster, and each balcony recess to its own corners', async () => {
    const model = await openModel(new Uint8Array(readFileSync(BLOC)));
    const set = generateDefaultSet(model, {})!;
    const plans = set.document.views.filter((v) => v.kind === 'plan');
    const drawings = await generateViewDrawings(plans, model.buildingMeshes, set.levels, model.extent!);
    expect(plans.length).toBeGreaterThanOrEqual(5);
    for (const { id, name } of plans) {
      const { strings } = planDimensions(planParts(drawings.get(id)!, model.buildingMeshes), { paperUnit: 0.1, textHeight: 0.25 });
      const figures = (s: PlannedString) => s.points.slice(1).map((p, i) => formatDimension('en', Math.hypot(p.x - s.points[i].x, p.y - s.points[i].y), { unit: 'm', precision: 2 }));
      const south = strings.filter((s) => s.outward.y > 0.5);
      const [front, recesses] = [south.filter((s) => s.key.endsWith('@0.02')), south.filter((s) => !s.key.endsWith('@0.02'))];
      expect(front.map((s) => [s.kind, figures(s)]), name).toEqual([
        ['inner', ['0.38', '3.35', '0.25', '3.35', '0.25', '0.38', '1.44', '0.33', '0.25', '2.75', '0.25', '0.33', '1.44', '0.38', '0.25', '3.35', '0.25', '3.35', '0.38']],
        ['middle', ['3.85', '3.60', '2.40', '3.00', '2.40', '3.60', '3.85']],
        ['overall', ['22.70']],
      ]);
      // The recesses: their openings and corners. No axes and no length from the first recess to the last.
      expect(recesses.map((s) => s.kind), name).toEqual(['inner']);
      // The one small figure is a real one: the entrance door stands 50 mm from the finished corner of its recess.
      expect(strings.flatMap(figures).filter((f) => Number(f) < 0.1), name).toEqual(name === 'Parter' ? ['0.05'] : []);
    }
  }, 300_000);
});
