/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL on a plan that already has dimensions (#967), on the 12 x 10 test house: a span already measured on that side, by
 * hand or by a string of an earlier run the user moved, is not measured again; what is left of a string goes on a line of its
 * own, never over the hand line; the hand work stays as drawn.
 */

import { describe, expect, it } from 'vitest';
import type { DraftEntity, Pt } from '../draft-types.js';
import { styleBookOf } from '../style-fit.js';
import { planDimAll, type DimAllInputs } from './dimall.js';
import { STEP_MM } from './plan.js';
import { house, part, rect, turned } from './fixture.js';
import { byHand, doubledSpans, movedOut, onTop, stringOf } from './hand-dims.fixture.js';
import { tableMeasure } from './measure.js';
import type { PlanPart } from './types.js';

const PAPER = 0.1;
const STEP = STEP_MM * PAPER;
let n = 0;
const inputs = (parts: readonly PlanPart[], placed: readonly DraftEntity[], rooms: DimAllInputs['rooms'] = []): DimAllInputs => ({
  viewId: 'v', layerId: 'l', placed, parts, rooms, obstacles: [], newId: () => `d${++n}`, book: styleBookOf(undefined, undefined), paperUnit: PAPER,
  settings: { textHeight: 0.25, textStyle: 'Standard', dimStyle: 'Standard' }, reader: { sectionLink: () => null, measure: tableMeasure }, rectsOf: () => [],
});
const dims = (parts: readonly PlanPart[], placed: readonly DraftEntity[] = [], rooms: DimAllInputs['rooms'] = []) => planDimAll(inputs(parts, placed, rooms)).add;
const of = (all: readonly DraftEntity[], key: string) => all.filter((d) => stringOf(d) === key);
const doubled = (all: readonly DraftEntity[]) => doubledSpans(all, 1.5);
const over = (all: readonly DraftEntity[]) => onTop(all, 0.05);
const lineOf = (d: DraftEntity, n: Pt) => {
  const s = d.shape as { at: Pt };
  return s.at.x * n.x + s.at.y * n.y;
};

const SOUTH = 'inner:0,-1@0.00';

describe('DIMALL on a plan with dimensions drawn by hand (#967)', () => {
  const first = dims(house());

  it('a facade chained by hand, aligned, nearer the wall: its spans are not drawn again; the other strings are', () => {
    const hand = of(first, SOUTH).map((d, i) => byHand(d, 'aligned', -0.6, `h${i}`));
    const add = dims(house(), hand);
    expect(doubled([...hand, ...add])).toEqual([]);
    expect(add.some((d) => stringOf(d) === SOUTH)).toBe(false);
    expect(add.length).toBe(first.length - hand.length);
  });

  it('the same chain drawn as linear dimensions counts too; on a turned house a linear one measures across the facade and does not', () => {
    const hand = of(first, SOUTH).map((d, i) => byHand(d, 'linear', 0, `h${i}`));
    expect(dims(house(), hand).some((d) => stringOf(d) === SOUTH)).toBe(false);
    const turnedFirst = dims(turned(house(), 0.3));
    const key = stringOf(turnedFirst[0]);
    const linear = of(turnedFirst, key).map((d, i) => byHand(d, 'linear', 0, `h${i}`));
    expect(dims(turned(house(), 0.3), linear).filter((d) => stringOf(d) === key)).toHaveLength(linear.length);
  });

  it('a dimension inside the building measuring the same points does not count for the facade', () => {
    const inside = of(first, SOUTH).map((d, i) => byHand(d, 'aligned', -2.5, `h${i}`));
    expect(inside.every((d) => (d.shape as { at: Pt }).at.y > 0)).toBe(true);
    expect(dims(house(), inside).filter((d) => stringOf(d) === SOUTH)).toHaveLength(inside.length);
  });

  it('half a string by hand on its line: the other half is added on the same line, after it, not over it', () => {
    const string = of(first, SOUTH);
    const hand = string.slice(0, 2).map((d, i) => byHand(d, 'aligned', 0, `h${i}`));
    const add = dims(house(), hand).filter((d) => stringOf(d) === SOUTH);
    expect(add.map((d) => d.params.dimAll)).toEqual(string.slice(2).map((d) => d.params.dimAll));
    expect(over([...hand, ...add])).toEqual([]);
  });

  it('a hand dimension over part of a string, on its line: what is left of the string stands a step further out', () => {
    const string = of(first, SOUTH);
    const s = string[1].shape as { a: Pt; b: Pt; at: Pt };
    // One figure for the first two spans, on the string's own line.
    const hand: DraftEntity = { ...byHand(string[0], 'aligned', 0, 'h0'), shape: { type: 'dimension', variant: 'aligned', a: (string[0].shape as { a: Pt }).a, b: s.b, at: s.at, height: 0.25 } };
    const all = dims(house(), [hand]);
    const add = all.filter((d) => stringOf(d) === SOUTH);
    expect(add).toHaveLength(string.length);
    // Beyond the hand line and the side's other strings (middle, overall), a step clear of each.
    const down = { x: 0, y: -1 };
    const others = [hand, ...all.filter((d) => stringOf(d).endsWith(SOUTH.slice(5)) && stringOf(d) !== SOUTH)].map((d) => lineOf(d, down));
    for (const d of add) for (const l of others) expect(lineOf(d, down) - l).toBeGreaterThanOrEqual(STEP * 0.99);
    expect(over([hand, ...all])).toEqual([]);
  });

  it('its own strings moved out 5 mm and a figure edited: a second run adds nothing', () => {
    const moved = first.map((d) => (stringOf(d) === SOUTH ? movedOut(d, 0.5) : d.params.dimAll === first[first.length - 1].params.dimAll ? { ...d, shape: { ...d.shape, text: '12.00' } as DraftEntity['shape'] } : d));
    expect(dims(house(), moved)).toEqual([]);
  });

  it('the model reloaded with a cross wall moved 10 cm: the spans it changed are added on a line of their own, nothing twice', () => {
    // The house before the reload: the cross wall meeting the south facade stood 10 cm further east.
    const before = house().map((p) => (p.kind === 'wall' && p.rings[0][0].x === 7.4 ? part('wall', rect(7.5, 0.3, 7.74, 6)) : p));
    const old = dims(before);
    const add = dims(house(), old);
    expect(add.length).toBeGreaterThan(0);
    expect(doubled([...old, ...add])).toEqual([]);
    expect(over([...old, ...add])).toEqual([]);
    expect(dims(house(), [...old, ...add])).toEqual([]);
  });
});

describe('DIMALL on a room already measured by hand (#967)', () => {
  const ring = rect(0.3, 0.3, 7.4, 9.7);
  const rooms = [{ guid: 'R1', ring }];
  const first = dims(house(), [], rooms).filter((d) => stringOf(d).startsWith('room:'));

  it('a hand dimension between the same two faces inside the room counts; the same outside it does not', () => {
    expect(first.length).toBeGreaterThan(0);
    const width = first[0];
    const hand = byHand(width, 'aligned', 0.4, 'h0');
    const again = dims(house(), [hand], rooms).filter((d) => stringOf(d) === stringOf(width));
    expect(again).toEqual([]);
    const s = width.shape as { a: Pt; b: Pt; at: Pt };
    const outside: DraftEntity = { ...hand, shape: { ...(hand.shape as object), at: { x: s.at.x, y: -3 } } as DraftEntity['shape'] };
    expect(s.a.y === s.b.y).toBe(true);
    expect(dims(house(), [outside], rooms).filter((d) => stringOf(d) === stringOf(width))).toHaveLength(1);
  });
});
