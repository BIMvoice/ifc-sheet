/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The gable roof of AC20-FZK-Haus is two `IfcSlab` ROOF pieces, "Dach-1" and "Dach-2", whose upper surfaces meet in the
 * ridge: x -0.5 to 12.5 at z -5, 6.318 m up. Seen above a plan's cut, the roof is drawn as the dashed outline of the two
 * slabs' united footprint (#1041), and the union dropped the ridge, so the gable read as a flat box. The ridge is drawn
 * again, and nothing else of the slabs is (their thickness, underside and the seam's end faces stay out).
 *
 * The roof is wholly above the cut of a plan only when the cut is under its eaves (2.911 m): the Dachgeschoss plan here
 * is cut 0.1 m above its floor, as C20-Institute's top plan sees its barrel roof. Run through the engine's own
 * `generateViewDrawings`, which the app's `useDrawingGeneration` matches by calling the same `drawingWithRoofOutline`.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import { generateDefaultSet } from './index.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { storeyFloorsOf } from './plan-projection.js';
import { levelFloorY } from './view-defaults.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built' : null;

const EAVES = 2.911;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
const lengthOf = (l: DrawingLine) => Math.hypot(l.line.end.x - l.line.start.x, l.line.end.y - l.line.start.y);
/** On the 13 x 11 m rectangle the two slabs cover together: x -0.5 to 12.5, z -10.5 to 0.5. */
const onOutline = (l: DrawingLine) => {
  const { start: s, end: e } = l.line;
  return (near(s.x, e.x) && (near(s.x, -0.5) || near(s.x, 12.5))) || (near(s.y, e.y) && (near(s.y, -10.5) || near(s.y, 0.5)));
};

describe.skipIf(missing !== null)('the ridge of AC20-FZK-Haus above a plan cut (after #1041)', () => {
  let model: OpenedModel;
  let drawing: Drawing2D;
  let slabs: Set<number>;

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(model);
    if (!set) throw new Error('no set');
    slabs = new Set(model.buildingMeshes.filter((m) => /^Dach-[12]$/.test(String(model.dataStore.getEntity?.(m.expressId)?.attributes?.[2]))).map((m) => m.expressId));
    expect(slabs.size, 'the two roof slabs').toBe(2);
    const top = set.document.views.find((v) => v.kind === 'plan' && v.name === 'Dachgeschoss');
    if (!top || top.kind !== 'plan') throw new Error('no Dachgeschoss plan');
    const level = set.levels.find((l) => l.id === top.level.id) ?? top.level;
    const view = { ...top, cutHeight: 0.1 };
    expect(levelFloorY(level) + view.cutHeight, 'the cut is under the eaves').toBeLessThan(EAVES);
    const drawings = await generateViewDrawings([view], model.buildingMeshes, set.levels, model.extent!, () => {}, () => {},
      storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy), [], model.dataStore);
    const d = drawings.get(view.id);
    if (!d) throw new Error('no drawing');
    drawing = d;
  }, 180_000);

  it('draws the ridge where the two slabs meet, dashed, 13 m long at z -5', () => {
    const roof = drawing.lines.filter((l) => slabs.has(l.entityId));
    expect(roof.length, 'the roof is drawn').toBeGreaterThan(0);
    expect(roof.every((l) => l.category === 'projection' && l.visibility === 'hidden'), 'all dashed').toBe(true);
    const inside = roof.filter((l) => !onOutline(l));
    expect(inside, 'one line inside the outline').toHaveLength(1);
    const [ridge] = inside;
    expect(near(ridge.line.start.y, -5) && near(ridge.line.end.y, -5), 'on the slabs\' shared top edge, z -5').toBe(true);
    expect([ridge.line.start.x, ridge.line.end.x].sort((a, b) => a - b)).toEqual([expect.closeTo(-0.5, 3), expect.closeTo(12.5, 3)]);
    expect(lengthOf(ridge)).toBeCloseTo(13, 3);
  });

  it('draws nothing else of the slabs but the outline of their footprint', () => {
    const outline = drawing.lines.filter((l) => slabs.has(l.entityId) && onOutline(l));
    // 2 x (13 + 11) m: the eaves and the verges, once each.
    expect(outline.reduce((n, l) => n + lengthOf(l), 0)).toBeCloseTo(48, 3);
  });
});
