/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The project store takes the loaded levels when a storey moves between levels under the same names and floors. An architecture
 * model with two buildings, A and B, both with a Ground at floor 0; then a structure model whose footprint covers B only. While it
 * streams it has no meshes, so no footprint: its Ground goes with A's level, the first at its height. Once its meshes are in it
 * belongs to B's. Names, elevations and floors are what they were, and the store compared only those: it kept the old levels, B's
 * level without the structure's storey, so a plan of B's ground floor never read the structure model's storey.
 */

import '@/test/setup-dom.js';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resetProject, syncProjectWithModels, useProjectStore } from './project-store';
import type { StoreyBuilding, StoreyInput } from './view-defaults';

const MODELS = [{ key: 'arch', name: 'arch' }, { key: 'str', name: 'str' }];
const box = (x0: number, x1: number) => ({ min: { x: x0, z: -8 }, max: { x: x1, z: 0 } });
const A: StoreyBuilding = { model: 'arch', id: 1, name: 'House A', footprint: box(0, 10) };
const B: StoreyBuilding = { model: 'arch', id: 2, name: 'House B', footprint: box(20, 30) };
const architecture: StoreyInput[] = [
  { name: 'Ground', elevation: 0, globalId: 'A0', floorY: 0, building: A },
  { name: 'Ground', elevation: 0, globalId: 'B0', floorY: 0, building: B },
];
/** The structure's Ground, its footprint not read yet (`streaming`) or over House B. */
const structure = (streaming: boolean): StoreyInput => ({ name: 'Ground', elevation: 0, globalId: 'S0', floorY: 0, building: { model: 'str', id: 5, name: 'Structure', ...(streaming ? {} : { footprint: box(21, 29) }) } });
const holding = (name: string) => useProjectStore.getState().levels.find((l) => l.name === name)?.storeyGlobalIds;

describe('the project store, when a storey moves between levels of one name and floor', () => {
  beforeEach(() => resetProject());

  it('takes the levels its footprint puts it in once the meshes are in', () => {
    syncProjectWithModels(MODELS, [...architecture, structure(true)]);
    assert.deepEqual(holding('Ground (House A)'), ['A0', 'S0'], 'while it streams, the structure goes with the first level at its height');
    assert.deepEqual(holding('Ground (House B)'), ['B0']);
    syncProjectWithModels(MODELS, [...architecture, structure(false)]);
    assert.deepEqual(holding('Ground (House A)'), ['A0']);
    assert.deepEqual(holding('Ground (House B)'), ['B0', 'S0']);
  });
});
