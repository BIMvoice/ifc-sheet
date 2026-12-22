/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Two buildings on a slope (`packages/ifcsheet/src/__fixtures__/staggered-buildings.ifc`): House A at 0.0, House B 4.5 m higher,
 * each with a Ground (Elevation 0.0) and a First (Elevation 3.0). Loaded as the viewer holds a model, the level list the Wall
 * reads (`modelLevels` into `syncProjectWithModels`) had two levels, matched on the stated elevation alone; it has four, one per
 * floor, each with its plan cut above its own floor, as the engine's (`levels-staggered-buildings.test.ts`). No geometry engine
 * runs: the model is parsed and given the frame of meshes that were not moved, so a floor is its placement's height.
 */

import '@/test/setup-dom.js';
import { before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { GeometryResult } from '@ifc-lite/geometry';
import { IfcParser } from '@ifc-lite/parser';
import { useViewerStore, type FederatedModel } from '@/store';
import { fixtureModel, fixtureModels } from '@/test/store-fixture';
import { clearDraftHistory } from '@/drafting/draft-store';
import { ensureDrawingSet } from './drawing-set-actions';
import { modelLevels } from './model-levels';
import { removeProjectItem, resetProject, syncProjectWithModels, useProjectStore } from './project-store';
import { DEFAULT_PLAN_CUT_HEIGHT_M, levelFloorY, resolvePlanLevel } from './view-defaults';
import type { PlanProjectView } from './types';

const FIXTURE = new URL('../../../../packages/ifcsheet/src/__fixtures__/staggered-buildings.ifc', import.meta.url);
const BOX = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } };
/** Meshes neither shifted nor re-based: a storey's floor is its placement's height. */
const GEOMETRY = {
  meshes: [], totalTriangles: 0, totalVertices: 0,
  coordinateInfo: { originShift: { x: 0, y: 0, z: 0 }, originalBounds: BOX, shiftedBounds: BOX, hasLargeCoordinates: false },
} as unknown as GeometryResult;
/** The two houses, 30 by 10 m on plan, 10.5 m from House A's floor to House B's top. */
const BOUNDS = { min: { x: -1, y: 0, z: -11 }, max: { x: 31, y: 10.5, z: 1 } };
const NAMES = ['First (House A)', 'First (House B)', 'Ground (House A)', 'Ground (House B)'];

const state = () => useProjectStore.getState();
const plans = () => state().views.filter((v): v is PlanProjectView => v.kind === 'plan');
const round = (n: number) => Math.round(n * 1000) / 1000;

before(async () => {
  const bytes = readFileSync(FIXTURE);
  const ds = await new IfcParser().parseColumnar(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, { disableWorkerScan: true });
  const model = { ...fixtureModel('m'), ifcDataStore: ds, geometryResult: GEOMETRY } as unknown as FederatedModel;
  useViewerStore.setState({ ...fixtureModels(model), geometryResult: GEOMETRY, mutationViews: new Map(), mutationVersion: 0 });
});

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  // What the app does when a model loads: the levels of its storeys, a plan per level.
  syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
});

describe('two buildings whose storeys state one elevation at different heights, in the app', () => {
  it('reads each storey with its building', () => {
    assert.deepEqual(modelLevels('m').map((l) => `${l.name} ${l.building}`).sort(), ['First House A', 'First House B', 'Ground House A', 'Ground House B']);
  });

  it('lists four levels, one per floor, named with their buildings', () => {
    // On main: 'First' and 'Ground', each holding both buildings' storeys at House A's floor.
    assert.deepEqual(state().levels.map((l) => [l.name, round(levelFloorY(l)), l.storeyGlobalIds.length]), [
      ['First (House B)', 7.5, 1], ['First (House A)', 3, 1], ['Ground (House B)', 4.5, 1], ['Ground (House A)', 0, 1],
    ]);
  });

  it('gives each level a plan of its own, cut above its own floor', () => {
    const levels = state().levels;
    assert.deepEqual(plans().map((p) => p.name).sort(), NAMES);
    const resolved = plans().map((p) => resolvePlanLevel(p, levels));
    assert.equal(new Set(resolved).size, 4, 'no two plans are of one level');
    for (const [i, plan] of plans().entries()) {
      const level = resolved[i];
      assert.ok(level, `${plan.name} resolves`);
      assert.equal(level.name, plan.name);
      const floor = levelFloorY(level);
      const cut = floor + plan.cutHeight;
      assert.ok(cut > floor && cut <= floor + DEFAULT_PLAN_CUT_HEIGHT_M + 1e-9, `${plan.name}: cut at ${cut}, floor at ${floor}`);
    }
  });

  it('making the set whole draws a removed plan of one building\'s ground floor again, not taking the other\'s for it', () => {
    const removed = plans().find((p) => p.name === 'Ground (House B)');
    assert.ok(removed, 'House B has a ground floor plan');
    removeProjectItem(removed.id);
    ensureDrawingSet(null, BOUNDS);
    assert.deepEqual(plans().map((p) => p.name).sort(), NAMES);
    const again = plans().find((p) => p.name === 'Ground (House B)');
    assert.ok(again);
    const level = resolvePlanLevel(again, state().levels);
    assert.ok(level);
    assert.equal(round(levelFloorY(level) + again.cutHeight), 5.7);
  });
});

describe('the architecture and structure models of one building, in the app', () => {
  it('keeps the architecture and structure models of one building one level per stated elevation, their floors 0.4 m apart', () => {
    resetProject();
    // The structure model places its storeys at the top of the slab, 0.4 m under the architecture model's finished floor.
    syncProjectWithModels([{ key: 'arch', name: 'arch' }, { key: 'str', name: 'str' }], [
      { name: 'Level 0', elevation: 0, globalId: 'A0', floorY: 0, building: 'Architecture' },
      { name: 'Structure L0', elevation: 0, globalId: 'S0', floorY: -0.4, building: 'Structure' },
      { name: 'Level 1', elevation: 3, globalId: 'A1', floorY: 3, building: 'Architecture' },
      { name: 'Structure L1', elevation: 3, globalId: 'S1', floorY: 2.6, building: 'Structure' },
    ]);
    assert.deepEqual(state().levels.map((l) => [l.name, levelFloorY(l), [...l.storeyGlobalIds].sort()]), [['Level 1', 3, ['A1', 'S1']], ['Level 0', 0, ['A0', 'S0']]]);
    assert.deepEqual(plans().map((p) => p.name), ['Level 1', 'Level 0']);
  });
});
