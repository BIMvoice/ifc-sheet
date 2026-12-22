/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The app's live plan cut over two IfcBuildings of one file keeps under the next floor of its own building only, as the sheet plans
 * do (`defaultPlanCutHeight` over levels that carry their `buildingKey`). The plan pane (`storeyPlanCutHeight`) and the Section bar
 * and floor-plan command (`collectStoreys`, `storeyCutElevation`) read which building a storey stands in through the engine's
 * `storeyBuildingKeys`; they passed bare elevations, so another building's floor was taken for the next one.
 *
 * The fixture is `packages/ifcsheet/src/__fixtures__/staggered-buildings.ifc` with House B 1.5 m over House A and its storeys stating
 * that height (Elevation 1.5 and 4.5; the live cut reads the stated Elevation). House A's Ground, at 0.0, was cut at
 * min(1.2, max(1.5 - 0.5, 1.5 / 2)) = 1.0 m, House B's Ground counted as its next floor; House B's Ground, at 1.5, at 1.0 m too, under
 * House A's First at 3.0. Each is now cut at the default 1.2 m: before the fix every 1.2 below reads 1.0.
 */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IfcParser } from '@ifc-lite/parser';
import { DEFAULT_PLAN_CUT_HEIGHT_M } from '@bimvoice/ifcsheet';
import { collectStoreys, storeyCutElevation } from '@/lib/section/section-distance';
import { storeyPlanCutHeight } from './usePlanCut.js';

const FIXTURE = new URL('../../../../../../packages/ifcsheet/src/__fixtures__/staggered-buildings.ifc', import.meta.url);
const CHANGES: [from: string, to: string][] = [
  ['#23=IFCCARTESIANPOINT((20.,0.,4.5));', '#23=IFCCARTESIANPOINT((20.,0.,1.5));'],
  ["'Ground',$,$,#29,$,$,.ELEMENT.,0.);", "'Ground',$,$,#29,$,$,.ELEMENT.,1.5);"],
  ["'First',$,$,#33,$,$,.ELEMENT.,3.);", "'First',$,$,#33,$,$,.ELEMENT.,4.5);"],
];
/** The storeys' express ids in the fixture: House A's Ground and First, House B's Ground and First. */
const A_GROUND = 18, A_FIRST = 22, B_GROUND = 30, B_FIRST = 34;

async function staggered() {
  let text = readFileSync(FIXTURE, 'utf8');
  for (const [from, to] of CHANGES) {
    if (!text.includes(from)) throw new Error(`staggered-buildings.ifc no longer holds ${from}, which the test moves`);
    text = text.replace(from, to);
  }
  const bytes = new Uint8Array(new TextEncoder().encode(text));
  return new IfcParser().parseColumnar(bytes.slice().buffer, { disableWorkerScan: true });
}

describe('the live plan cut over two buildings of one file', () => {
  it('the fixture is what the test needs: House B\'s floors 1.5 m over House A\'s', async () => {
    const store = await staggered();
    const elevations = store.spatialHierarchy?.storeyElevations;
    assert.deepEqual([A_GROUND, A_FIRST, B_GROUND, B_FIRST].map((id) => elevations?.get(id)), [0, 3, 1.5, 4.5]);
  });

  it('the plan pane cuts each ground floor at 1.2 m, passing over the other building\'s floor', async () => {
    const store = await staggered();
    assert.equal(storeyPlanCutHeight(store, null, A_GROUND), DEFAULT_PLAN_CUT_HEIGHT_M);
    assert.equal(storeyPlanCutHeight(store, null, B_GROUND), DEFAULT_PLAN_CUT_HEIGHT_M);
    assert.equal(DEFAULT_PLAN_CUT_HEIGHT_M, 1.2);
  });

  it('the Section bar and the floor-plan command cut them where the plan pane does', async () => {
    const store = await staggered();
    const storeys = collectStoreys(new Map([['m', { ifcDataStore: store }]]), null);
    const storey = (id: number) => {
      const found = storeys.find((s) => s.expressId === id);
      assert.ok(found, `storey #${id} is listed`);
      return found;
    };
    const a = storey(A_GROUND), b = storey(B_GROUND);
    assert.notEqual(a.buildingKey, b.buildingKey, 'the two ground floors stand in two buildings');
    assert.equal(storey(A_FIRST).buildingKey, a.buildingKey);
    assert.equal(storeyCutElevation(a, storeys), 1.2);
    assert.ok(Math.abs(storeyCutElevation(b, storeys) - 2.7) < 1e-12, `House B's Ground is cut at 2.7, not ${storeyCutElevation(b, storeys)}`);
  });
});
