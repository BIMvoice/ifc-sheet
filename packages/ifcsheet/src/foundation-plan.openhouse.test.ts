/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1031 on a committed model that has a footing: IfcOpenHouse (IFC4) has one storey at 0 and one IfcFooting
 * (STRIP_FOOTING), a 10.1 x 5.46 m block from -2.0 m up to the floor, 50 mm wider than the walls on every side. Its
 * default set changes with #1031: the plan of its one storey gets a depth down to the footing's underside and draws it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { PlanProjectView } from './document.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { storeyFloorsOf } from './plan-projection.js';
import { levelFloorY, resolvePlanLevel } from './view-defaults.js';

const HOUSE = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/IfcOpenHouse_IFC4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(HOUSE) ? 'IfcOpenHouse_IFC4.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the IfcOpenHouse foundations test: ${missing}`);

const footing = (d: Drawing2D): DrawingLine[] => d.lines.filter((l) => l.ifcType === 'IfcFooting');

describe.skipIf(missing !== null)('the plan of IfcOpenHouse sees down to its footing and draws it (#1031)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let plans: PlanProjectView[];
  const draw = async (view: PlanProjectView): Promise<Drawing2D> => {
    const floors = storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy);
    const out = await generateViewDrawings([view], model.buildingMeshes, set.levels, model.extent!, (_v, e) => { throw e; }, () => {}, floors, [], model.dataStore);
    const d = out.get(view.id);
    if (!d) throw new Error(`no drawing for ${view.name}`);
    return d;
  };

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(HOUSE)));
    const made = generateDefaultSet(model, { now: 0 });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
    plans = set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan' && !v.site && !v.discipline);
  }, 300_000);

  it('the premise: one storey plan, and one footing whose underside is 2.0 m below its floor', () => {
    expect(plans.length).toBe(1);
    expect(new Set(model.buildingMeshes.filter((m) => m.ifcType === 'IfcFooting').map((m) => m.expressId)).size).toBe(1);
    const floor = levelFloorY(resolvePlanLevel(plans[0], set.levels) ?? plans[0].level);
    expect(floor - model.foundationBottom!).toBeCloseTo(2, 4);
  });

  it('the plan sees from its cut to a centimetre past the footing\'s underside', () => {
    expect(plans[0].cutHeight).toBeGreaterThan(0);
    expect(plans[0].viewDepth).toBe((Math.round((plans[0].cutHeight + 2) * 100) + 1) / 100);
  });

  it('the plan draws the footing below its cut, never cut, as wide as the footing is', async () => {
    const lines = footing(await draw(plans[0]));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((l) => l.category === 'cut')).toEqual([]);
    const xs = lines.flatMap((l) => [l.line.start.x, l.line.end.x]);
    const ys = lines.flatMap((l) => [l.line.start.y, l.line.end.y]);
    const spans = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].sort((a, b) => a - b);
    expect(spans[0]).toBeCloseTo(5.46, 1);
    expect(spans[1]).toBeCloseTo(10.1, 1);
  });
});
