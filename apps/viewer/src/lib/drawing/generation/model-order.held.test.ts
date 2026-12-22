/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a sheet reads beside its views' drawings (door and window symbols, coloured surfaces) is read from the model's
 * meshes in the model's order, whatever order the geometry workers delivered them in: `heldInModelOrder` gives one order
 * for one model, an element's own meshes included, and works it out once per mesh list.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { heldInModelOrder, inModelOrder } from './model-order';

interface Mesh { expressId: number; modelIndex?: number; positions: Float32Array; indices: Uint32Array; color: [number, number, number, number]; k: string }
const mesh = (k: string, expressId: number, x: number, modelIndex?: number): Mesh =>
  ({ k, expressId, ...(modelIndex === undefined ? {} : { modelIndex }), positions: new Float32Array([x, 0, 0, x + 1, 0, 0, x, 1, 0]), indices: new Uint32Array([0, 1, 2]), color: [1, 1, 1, 1] });

/** A door of two leaves (two meshes of one element), a wall, and a wall of a second model. */
const MODEL = [mesh('door-a', 20, 0), mesh('door-b', 20, 3), mesh('wall', 10, 0), mesh('linked', 5, 0, 1)];
const keys = (meshes: readonly Mesh[]) => meshes.map((m) => m.k);

describe('the meshes a sheet reads, in the model\'s order', () => {
  it('is one order however the workers delivered them, the meshes of one element included', () => {
    const expected = ['wall', 'door-a', 'door-b', 'linked'];
    assert.deepEqual(keys(heldInModelOrder(MODEL)), expected);
    // The two leaves the other way round: before, an element's meshes kept the order they came in, and this read door-b first.
    assert.deepEqual(keys(heldInModelOrder([MODEL[3], MODEL[1], MODEL[2], MODEL[0]])), expected);
    assert.deepEqual(keys(heldInModelOrder([...MODEL].reverse())), expected);
    assert.deepEqual(keys(inModelOrder([...MODEL].reverse())), expected);
  });

  it('is worked out once per mesh list, again when the list has grown, and leaves the list as it is', () => {
    const loading = [MODEL[1], MODEL[2]];
    const first = heldInModelOrder(loading);
    assert.equal(heldInModelOrder(loading), first, 'the same list gives the same array');
    assert.deepEqual(keys(loading), ['door-b', 'wall'], 'the model\'s own list is not reordered');
    loading.push(MODEL[0]);
    assert.deepEqual(keys(heldInModelOrder(loading)), ['wall', 'door-a', 'door-b']);
    assert.equal(heldInModelOrder(undefined), undefined);
  });
});
