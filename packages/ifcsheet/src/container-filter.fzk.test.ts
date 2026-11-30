/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A view limited to spatial containers (#933) is drawn limited by the headless engine, as the app draws it: a plan limited to the ground
 * floor holds no element of the upper storey, and the sheets and annotations read from what is kept. AC20-FZK-Haus.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { SpatialNode } from '@ifc-lite/data';
import { beforeAll, describe, expect, it } from 'vitest';
import { containerIndexOf, generateDefaultSet, meshesOfView, type DefaultSet, type ProjectView } from './index.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus container limit test: ${missing}`);

describe.skipIf(missing)('a view limited to containers, drawn by the engine (#933)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let ground: string;
  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    set = generateDefaultSet(model, { now: 0 })!;
    const all = (n: SpatialNode): SpatialNode[] => [n, ...n.children.flatMap(all)];
    const storey = (model.dataStore.spatialHierarchy?.project?.children ?? []).flatMap(all).find((n) => n.name === 'Erdgeschoss')!;
    ground = model.dataStore.entities.getGlobalId(storey.expressId);
  });

  const planOf = (): ProjectView => set.document.views.find((v) => v.name === 'Erdgeschoss')!;
  const limitedPlan = (): ProjectView => ({ ...planOf(), graphics: { containers: { only: [ground] } } }) as ProjectView;
  const drawnIds = (d: { lines: { entityId: number }[]; cutPolygons: { entityId: number }[] }) => new Set([...d.lines.map((l) => l.entityId), ...d.cutPolygons.map((p) => p.entityId)]);

  it('draws no element of another storey, and fewer than the whole model, for a view limited to the ground floor', async () => {
    const index = containerIndexOf(model.dataStore);
    const inGround = (id: number) => index.chainOf(id).includes(ground);
    const call = (view: ProjectView) => generateViewDrawings([view], model.buildingMeshes, set.levels, model.extent!, undefined, undefined, null, [], model.dataStore);
    const whole = drawnIds((await call(planOf())).get(planOf().id)!);
    const limited = limitedPlan();
    const kept = drawnIds((await call(limited)).get(limited.id)!);
    expect(kept.size).toBeGreaterThan(0);
    expect([...kept].filter((id) => !inGround(id))).toEqual([]);
    // The unlimited drawing of the same plan draws something that is not on the ground floor, so the limit is what removed it.
    expect([...whole].some((id) => !inGround(id))).toBe(true);
  });

  it('leaves the meshes of other storeys out of what symbols and rooms are read from', () => {
    const index = containerIndexOf(model.dataStore);
    const shown = meshesOfView(model.buildingMeshes, limitedPlan().graphics, index);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(model.buildingMeshes.length);
    expect(shown.every((m) => index.chainOf(m.expressId).includes(ground))).toBe(true);
  });

  it('is the whole model for a view that limits nothing', () => {
    expect(meshesOfView(model.buildingMeshes, planOf().graphics, containerIndexOf(model.dataStore))).toBe(model.buildingMeshes);
  });
});
