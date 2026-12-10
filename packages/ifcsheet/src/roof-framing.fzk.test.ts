/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * AC20-FZK-Haus's attic plan (Dachgeschoss, cut 1 m above its floor) drew its roof framing, 42 rafters ("Sparren"), two
 * purlins ("Pfette") and the ridge beam ("First"), member by member as dashed lines above the cut, and the plan was
 * lost under them. A plan draws overhead the roof that covers it, not its framing (`roof-framing.ts`). The file states
 * no IfcRoof, so the members are found by the geometry rule: within the height of the two `IfcSlab` ROOF pieces.
 *
 * Run through the engine's own `generateViewDrawings`; the app's `useDrawingGeneration` calls the same
 * `drawingWithOverheadRoof`.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { generateDefaultSet } from './index.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { storeyFloorsOf } from './plan-projection.js';
import { levelFloorY } from './view-defaults.js';
import { roofFramingOf } from './roof-framing.js';
import { roofTest } from './roof-overhead.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built' : null;

const overhead = (l: DrawingLine) => l.category !== 'cut' && l.visibility === 'hidden';

describe.skipIf(missing !== null)('the roof framing of AC20-FZK-Haus above its attic plan', () => {
  let model: OpenedModel;
  let attic: Drawing2D;
  let ground: Drawing2D;
  let cutY: number;
  const nameOf = (id: number) => String(model.dataStore.getEntity?.(id)?.attributes?.[2] ?? '');
  const idsNamed = (re: RegExp) => new Set(model.buildingMeshes.filter((m) => re.test(nameOf(m.expressId))).map((m) => m.expressId));

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(model);
    if (!set) throw new Error('no set');
    const plans = set.document.views.filter((v) => v.kind === 'plan');
    const top = plans.find((v) => v.name === 'Dachgeschoss');
    const bottom = plans.find((v) => v.name === 'Erdgeschoss');
    if (!top || top.kind !== 'plan' || !bottom) throw new Error('no Dachgeschoss or Erdgeschoss plan');
    cutY = levelFloorY(top.level) + top.cutHeight;
    const drawings = await generateViewDrawings([top, bottom], model.buildingMeshes, set.levels, model.extent!, () => {}, () => {},
      storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy), [], model.dataStore);
    const a = drawings.get(top.id), g = drawings.get(bottom.id);
    if (!a || !g) throw new Error('no drawing');
    attic = a;
    ground = g;
  }, 180_000);

  it('finds the 42 rafters, the purlins and the ridge beam by geometry, and not the downstand beam', () => {
    const framing = roofFramingOf(model.buildingMeshes, roofTest(model.dataStore));
    const found = new Set([...framing.members.keys()].map((k) => nameOf(Number(k.split(':')[1]))));
    expect([...found].filter((n) => n.startsWith('Sparren-'))).toHaveLength(42);
    for (const beam of ['Pfette-1-1', 'Pfette-2-1', 'First']) expect(found.has(beam), beam).toBe(true);
    expect(found.has('Unterzug-1'), 'the downstand beam is not roof framing').toBe(false);
    expect(new Set(framing.members.values())).toEqual(new Set(['geometry'])); // the file aggregates no IfcRoof
  });

  it('draws no dashed line of a roof member on the attic plan', () => {
    const members = idsNamed(/^(Sparren-\d+|Pfette-\d-1|First)$/);
    expect(members.size).toBe(45);
    expect(attic.lines.filter((l) => overhead(l) && members.has(l.entityId))).toEqual([]);
  });

  it('keeps the roof drawn above the cut, dashed', () => {
    const slabs = idsNamed(/^Dach-[12]$/);
    expect(attic.lines.filter((l) => overhead(l) && slabs.has(l.entityId)).length).toBeGreaterThan(0);
  });

  // FZK's doors are all on the ground floor (0 to 2.38 m): the attic cut crosses none, so the door check holds for any model.
  it('keeps every wall and door the attic plan cuts', () => {
    const atCut = (m: MeshData) => {
      const y0 = m.origin?.[1] ?? 0;
      let lo = Infinity, hi = -Infinity;
      for (let i = 1; i < m.positions.length; i += 3) { lo = Math.min(lo, m.positions[i] + y0); hi = Math.max(hi, m.positions[i] + y0); }
      return lo < cutY && hi > cutY;
    };
    const crossed = (re: RegExp) => new Set(model.buildingMeshes.filter((m) => re.test(m.ifcType ?? '') && atCut(m)).map((m) => m.expressId));
    const walls = crossed(/^IFCWALL(STANDARDCASE)?$/i), doors = crossed(/^IFCDOOR$/i);
    expect(walls.size, 'the attic cut crosses walls').toBeGreaterThan(0);
    const cut = new Set(attic.lines.filter((l) => l.category === 'cut').map((l) => l.entityId));
    const drawn = new Set(attic.lines.map((l) => l.entityId));
    for (const id of walls) expect(cut.has(id), `wall ${nameOf(id)} is cut`).toBe(true);
    for (const id of doors) expect(drawn.has(id), `door ${nameOf(id)} is drawn`).toBe(true);
  });

  it('keeps the ground floor plan\'s downstand beam dashed: no roof is drawn above that plan', () => {
    const beam = idsNamed(/^Unterzug-1$/);
    expect(ground.lines.filter((l) => overhead(l) && beam.has(l.entityId)).length).toBeGreaterThan(0);
  });
});
