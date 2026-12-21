/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The two pieces a sheet drawn in slices stands on (`paper-capture.ts`, `shared-memo.ts`): a value left for later is
 * given as "not there yet", worked out once in turns and then found by the same key and inputs; and a pen's path data
 * goes back into the text exactly where its mark stood, or not at all.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PenData } from './paper-capture';
import { memoOn, memoOnLater, sharedMemo, type MemoQueue, type Steps } from './shared-memo';

describe('memoOnLater', () => {
  it('with a queue gives the stand-in, works the value out once in turns, and the next call finds it', async () => {
    const memo = sharedMemo<number[]>();
    const key = {};
    const deps = [key, 3];
    let runs = 0;
    let turns = 0;
    const steps = function* (): Steps<number[]> { runs++; yield; yield; return [1, 2, 3]; };
    const pending: Parameters<MemoQueue['later']>[] = [];
    const queue: MemoQueue = { later: (...work) => void pending.push(work) };
    const standIn: number[] = [];
    // Two renders ask before the work is done: both get the stand-in, and the work is still done once.
    assert.equal(memoOnLater(memo, key, deps, steps, queue, standIn, 'pens'), standIn);
    assert.equal(memoOnLater(memo, key, deps, steps, queue, standIn, 'pens'), standIn);
    assert.deepEqual([runs, pending.map((p) => p[0])], [0, ['pens', 'pens']]);
    for (const [, run] of pending) await run(async () => { turns++; });
    assert.deepEqual([runs, turns], [1, 2], 'worked out once, a turn at each step');
    const value = memoOnLater(memo, key, deps, steps, queue, standIn, 'pens');
    assert.deepEqual(value, [1, 2, 3]);
    assert.equal(pending.length, 2, 'nothing more is left for later');
    assert.equal(memoOn(memo, key, deps, () => [9]), value, 'held where memoOn finds it');
    // Other inputs are another value.
    assert.equal(memoOnLater(memo, key, [key, 4], steps, queue, standIn, 'pens'), standIn);
  });

  it('with no queue works the value out at once, as memoOn does', () => {
    const memo = sharedMemo<string>();
    const key = {};
    let runs = 0;
    const steps = function* (): Steps<string> { runs++; yield; return 'made'; };
    assert.equal(memoOnLater(memo, key, [1], steps, null, 'not yet', 'style'), 'made');
    assert.equal(memoOnLater(memo, key, [1], steps, null, 'not yet', 'style'), 'made');
    assert.equal(runs, 1);
  });
});

describe('PenData', () => {
  it('puts each path\'s data back where its mark stood, as the d attribute', () => {
    const pens = new PenData();
    const a = {}, b = {};
    const first = pens.markOf(a, 'M0 0L1 1');
    const second = pens.markOf(b, 'M2 2L3 3Z');
    assert.equal(pens.markOf(a, 'M0 0L1 1'), first, 'the same pen keeps its mark');
    const text = `<svg><path data-dxf-layer="CUT" data-pen-d="${first}" fill="none"/><path data-pen-d="${second}" stroke="#000"/></svg>`;
    assert.equal(pens.restoredIn(text, 2), '<svg><path data-dxf-layer="CUT" d="M0 0L1 1" fill="none"/><path d="M2 2L3 3Z" stroke="#000"/></svg>');
  });

  it('gives nothing when the text does not hold every mark of the page, and leaves what only looks like a mark', () => {
    const pens = new PenData();
    const mark = pens.markOf({}, 'M0 0L1 1');
    const other = new PenData().markOf({}, 'M5 5');
    const text = `<svg><path data-pen-d="${mark}"/><text>a note saying data-pen-d="${other}"</text></svg>`;
    assert.equal(pens.restoredIn(text, 2), null);
    assert.equal(pens.restoredIn(text, 1), `<svg><path d="M0 0L1 1"/><text>a note saying data-pen-d="${other}"</text></svg>`);
  });

  it('keeps in the page path data that XML would write differently in an attribute', () => {
    const pens = new PenData();
    assert.equal(pens.markOf({}, 'M0 0 "L" 1 1'), null);
    assert.equal(pens.markOf({}, 'M0 0\nL1 1'), null);
    assert.equal(pens.count, 0);
  });
});
