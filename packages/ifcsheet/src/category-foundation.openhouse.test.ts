/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Foundations: a category and pen of their own, on IfcOpenHouse's one IfcFooting: the plan of its storey sees it below the
 * cut, the sections cut through it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { DrawingLine } from '@ifc-lite/drawing-2d';
import { generateDefaultSet } from './default-set.js';
import { categoryIdOf } from './element-graphics.js';
import { generateViewDrawings, openModel } from './headless.js';
import { storeyFloorsOf } from './plan-projection.js';
import { PEN_TABLE, viewStyler } from './view-style.js';

const HOUSE = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/IfcOpenHouse_IFC4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(HOUSE) ? 'IfcOpenHouse_IFC4.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the IfcOpenHouse foundation pen test: ${missing}`);

describe.skipIf(missing !== null)('foundations: a category and pen of their own, on IfcOpenHouse', () => {
  let plan: DrawingLine[];
  let sections: DrawingLine[];

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(HOUSE)));
    const set = generateDefaultSet(model, { now: 0 });
    if (!set) throw new Error('no set: the model has no extent');
    const views = set.document.views.filter((v) => v.kind === 'section' || (v.kind === 'plan' && !v.site));
    const floors = storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy);
    const drawings = await generateViewDrawings(views, model.buildingMeshes, set.levels, model.extent!, (_v, e) => { throw e; }, () => {}, floors, [], model.dataStore);
    const footing = (kind: 'plan' | 'section') => views.filter((v) => v.kind === kind).flatMap((v) => drawings.get(v.id)?.lines.filter((l) => l.ifcType === 'IfcFooting') ?? []);
    plan = footing('plan');
    sections = footing('section');
  }, 300_000);

  it('foundations: a category and pen of their own takes every footing line out of `other`', () => {
    expect(plan.length).toBeGreaterThan(0);
    expect(sections.length).toBeGreaterThan(0);
    expect(new Set([...plan, ...sections].map((l) => categoryIdOf(l.ifcType)))).toEqual(new Set(['foundation']));
  });

  it('foundations: a category and pen of their own draws the footing\'s cut with the foundations\' pen, not `other`\'s', () => {
    const s = viewStyler({ graphics: undefined });
    const cut = sections.filter((l) => l.category === 'cut');
    expect(cut.length).toBeGreaterThan(0);
    const light = viewStyler({ graphics: { categories: { foundation: { lineWeight: 'light' } } } });
    const otherLight = viewStyler({ graphics: { categories: { other: { lineWeight: 'light' } } } });
    for (const l of cut) {
      expect(light.line(l).weight).toBe(PEN_TABLE.weights.light.cut);
      expect(otherLight.line(l)).toEqual(s.line(l));
    }
    for (const l of plan) expect(s.line(l)).toEqual(s.line({ ...l, ifcType: 'IfcColumn' }));
  });

  it('foundations: a category and pen of their own is hidden on its own, not with `other`', () => {
    const without = (id: string) => viewStyler({ graphics: { categories: { [id]: { visible: false } } } });
    for (const l of [...plan, ...sections]) {
      expect(without('foundation').line(l).visible).toBe(false);
      expect(without('other').line(l).visible).toBe(true);
    }
  });
});
