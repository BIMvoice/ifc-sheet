/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL's preview shows the tags it slides clear of its strings at their new place, not only the strings it adds: before, a
 * moved tag stayed where it was in the preview and jumped on Enter.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DraftEntity, EntityShape } from '../types';
import type { DraftContext } from './types';
import { placeAllStep } from './place-all';

const tag: DraftEntity = { id: 'tag', viewId: 'v', layerId: 'L', params: {}, shape: { type: 'text', p: { x: 1, y: 1 }, text: 'D1', height: 0.25, rotation: 0 } as EntityShape };
const added: DraftEntity = { id: 'dim', viewId: 'v', layerId: 'L', params: {}, shape: { type: 'dimension', variant: 'aligned', a: { x: 0, y: 0 }, b: { x: 3, y: 0 }, at: { x: 1.5, y: 1 }, height: 0.25 } as EntityShape };
const slid = { ...tag.shape, p: { x: 1, y: 2 } } as EntityShape;
const ctx = { entities: () => [tag], say: () => {} } as unknown as DraftContext;

describe('the place-all preview', () => {
  it('shows a draft the command moves at its new place, beside what it adds, and leaves the draft itself alone', () => {
    const step = placeAllStep(ctx, { add: [added], update: new Map([['tag', slid]]), messages: [] });
    const ghosts = step?.ghosts?.() ?? [];
    assert.deepEqual(ghosts.map((g) => g.id), ['dim', 'tag:moved']);
    assert.deepEqual(ghosts[1]!.shape, slid);
    assert.deepEqual(tag.shape, { type: 'text', p: { x: 1, y: 1 }, text: 'D1', height: 0.25, rotation: 0 }, 'the tag is not moved before Enter');
    assert.equal(step?.prompt().params?.count, 1, 'the count is of what it adds');
  });
  it('skips a moved draft that is no longer there', () => {
    const step = placeAllStep(ctx, { add: [added], update: new Map([['gone', slid]]), messages: [] });
    assert.deepEqual(step?.ghosts?.().map((g) => g.id), ['dim']);
  });
});
