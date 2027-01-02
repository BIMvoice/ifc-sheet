/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DraftEntity } from '@/drafting/types';
import { printsPastCrop } from './detail-dimensions';

const draft = (type: string) => ({ shape: { type } }) as unknown as DraftEntity;

describe('what a detail prints past its crop', () => {
  it('is its dimensions and its level marks, which stand beside it', () => {
    assert.deepEqual(['dimension', 'level', 'text', 'line'].map((t) => printsPastCrop({ detail: {} }, draft(t))), [true, true, false, false]);
  });

  it('is nothing on a view that is not a detail', () => {
    assert.deepEqual(['dimension', 'level'].map((t) => printsPastCrop({}, draft(t))), [false, false]);
  });
});
