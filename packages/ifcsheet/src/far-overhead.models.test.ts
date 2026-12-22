/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): a sample model's underground tank plan drew the outside road (#35839, 'Floor:FLO_AFL_ARC_Road_OutSide' on
 * RD_ROAD LEVEL) dashed, 13 m from the two tanks it cuts, and was framed 70 m wide. The road is the lowest element of the storey
 * above, so the plan's overhead band reaches its underside. `drawingWithoutFarOverhead` leaves it out. Measured across the ten
 * models of the milestone set, the tank plan losing the road is the only change on any of their 42 plans; here FZK (committed)
 * keeps the upper floor slab it sees overhead, the outline of its stair opening, and the sample model (`pnpm fixtures`) loses the road.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateDefaultSet } from './default-set.js';
import { openModel } from './headless.js';
import { storeyFloorsOf } from './plan-projection.js';
import { generateViewDrawings } from './view-drawings.js';
import { tableMeasure } from './dimall/measure.js';
import { crossReferenceMarks } from './cross-ref/plan.js';

const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const RVT01 = fileURLToPath(new URL('../../../tests/models/various/rvt01.ifc', import.meta.url));
const noWasm = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (noWasm) console.warn(`[ifcsheet] skipping the far overhead test: ${noWasm}`);
if (!existsSync(RVT01)) console.warn('[ifcsheet] skipping rvt01 in the far overhead test: run `pnpm fixtures`');

/** The plan named `name` as `ifcsheet build` draws it. */
async function planOf(file: string, name: RegExp) {
  const model = await openModel(new Uint8Array(readFileSync(file)));
  const set = generateDefaultSet(model, { now: 0 });
  if (!set || !model.extent) throw new Error(`no set for ${file}: the model has no extent`);
  const plan = set.document.views.find((v) => v.kind === 'plan' && name.test(v.name));
  if (!plan) throw new Error(`no plan ${name} in ${file}`);
  const floors = storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy);
  const drawings = await generateViewDrawings([plan], model.buildingMeshes, set.levels, model.extent, undefined, undefined, floors, undefined, model.dataStore);
  return drawings.get(plan.id)!;
}

describe.skipIf(noWasm !== null)('what a plan sees overhead far from what it cuts, on the models (#557)', () => {
  it('FZK\'s ground floor keeps the upper slab it sees overhead', async () => {
    const plan = await planOf(FZK, /^Erdgeschoss$/);
    expect(plan.lines.some((l) => l.entityId === 59290 && l.category !== 'cut')).toBe(true);
  }, 300_000);

  it('FZK\'s plans keep the line of every section of the set, each crossing the house they draw', async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(model, { now: 0 });
    if (!set || !model.extent) throw new Error('no set: the model has no extent');
    const plans = set.document.views.filter((v) => v.kind === 'plan' && /geschoss/i.test(v.name));
    const sections = set.document.views.filter((v) => v.kind === 'section').map((v) => v.id).sort();
    expect(plans.length, 'Erdgeschoss and Dachgeschoss').toBe(2);
    expect(sections.length, 'the set has sections').toBeGreaterThan(0);
    const floors = storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy);
    const drawings = await generateViewDrawings(plans, model.buildingMeshes, set.levels, model.extent, undefined, undefined, floors, undefined, model.dataStore);
    for (const plan of plans) {
      const marks = crossReferenceMarks({ drafts: [], view: plan, views: set.document.views, sheets: set.document.sheets, groundPlanId: undefined, bounds: drawings.get(plan.id)!.bounds, viewportScale: plan.scale ?? 100, measure: tableMeasure });
      const lined = [...new Set(marks.filter((d) => d.shape.type === 'line' && d.params['o.lineType'] === 'dashdot').map((d) => d.id.split(':section:')[1]?.replace(/:\d+~?.*$/, '')))].sort();
      expect(lined, plan.name).toEqual(sections);
    }
  }, 300_000);

  it.skipIf(!existsSync(RVT01))('a sample model\'s tank plan leaves out the outside road and is framed on its tanks', async () => {
    const plan = await planOf(RVT01, /TANK/);
    expect(plan.lines.some((l) => l.entityId === 35839)).toBe(false);
    expect(plan.bounds.max.x - plan.bounds.min.x, 'the plan is the width of its two tanks').toBeLessThan(10);
  }, 300_000);
});
