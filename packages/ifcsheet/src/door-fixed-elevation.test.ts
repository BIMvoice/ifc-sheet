/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * SWING_FIXED_LEFT / RIGHT (IFC4.3 `IfcDoorTypeOperationEnum`, #910): the plan draws one leaf over the half of the opening on its hinge side
 * and a fixed panel over the other half. The elevation drew the opening lines across the whole door, as if the fixed panel swung too. They
 * belong to the leaf only. Measured on `__fixtures__/bonsai-door-symbols.ifc`: its entrance door (0.9 m, SINGLE_SWING_LEFT by its type) with
 * the type's OperationType changed to each value, seen from the south elevation.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet } from './default-set.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import { viewOpeningSymbols } from './plan-openings.js';
import type { DraftShape } from './draft-types.js';

const FIXTURE = fileURLToPath(new URL('./__fixtures__/bonsai-door-symbols.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FIXTURE) ? 'fixture not found' : !existsSync(WASM) && !process.env.CI ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the fixed-panel door elevation test: ${missing}`);

const xs = (shapes: readonly DraftShape[]): { min: number; max: number } => {
  const all: number[] = [];
  for (const s of shapes) {
    if (s.type === 'polyline') all.push(...s.pts.map((p) => p.x));
    else if (s.type === 'line') all.push(s.a.x, s.b.x);
  }
  return { min: Math.min(...all), max: Math.max(...all) };
};

/** The x extent of the entrance door's opening lines on the elevations that draw them, with the door type's OperationType set to `operation`. */
async function entranceExtent(operation: string): Promise<{ min: number; max: number }> {
  const text = readFileSync(FIXTURE, 'utf8').replace(".DOOR.,.SINGLE_SWING_LEFT.,.F.,$);", `.DOOR.,.${operation}.,.F.,$);`);
  const model: OpenedModel = await openModel(new TextEncoder().encode(text));
  const set = generateDefaultSet(model, { now: 0 })!;
  const elevations = set.document.views.filter((v) => v.kind === 'elevation');
  const drawings = await generateViewDrawings(elevations, model.buildingMeshes, set.levels, model.extent!);
  const sources = { live: { dataStore: model.dataStore, view: null }, project: { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING } };
  const found = elevations.flatMap((v) => viewOpeningSymbols(model.buildingMeshes, drawings.get(v.id)!.config.plane, drawings.get(v.id)!, sources, undefined)
    .filter((s) => model.dataStore.entities.getName(s.id) === 'Entrance door' && s.shapes.length + (s.dashed?.length ?? 0) > 0));
  expect(found, 'the entrance door has opening lines on an elevation').toHaveLength(1);
  return xs([...found[0].shapes, ...(found[0].dashed ?? [])]);
}

describe.skipIf(missing !== null)('SWING_FIXED_* doors draw their opening lines on the swinging leaf only in an elevation (#910)', () => {
  let single: { min: number; max: number };
  let fixedLeft: { min: number; max: number };
  let fixedRight: { min: number; max: number };
  beforeAll(async () => {
    single = await entranceExtent('SINGLE_SWING_LEFT');
    fixedLeft = await entranceExtent('SWING_FIXED_LEFT');
    fixedRight = await entranceExtent('SWING_FIXED_RIGHT');
  }, 300_000);

  it('a single leaf takes the whole door (the premise)', () => {
    expect(single.max - single.min).toBeGreaterThan(0.5);
  });

  it('the leaf of a door with a fixed panel takes half the door, on its hinge side; the other hand takes the other half', () => {
    const width = single.max - single.min;
    const mid = (single.min + single.max) / 2;
    for (const f of [fixedLeft, fixedRight]) expect(f.max - f.min, 'half the width').toBeCloseTo(width / 2, 2);
    const [low, high] = fixedLeft.min < fixedRight.min ? [fixedLeft, fixedRight] : [fixedRight, fixedLeft];
    expect(low.min).toBeCloseTo(single.min, 2);
    expect(low.max).toBeCloseTo(mid, 2);
    expect(high.min).toBeCloseTo(mid, 2);
    expect(high.max).toBeCloseTo(single.max, 2);
  });
});
