/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An attic under a pitched roof: a house 12.00 by 10.00 whose gables the plan cuts from 1.21 to 8.79, and whose walls under the eaves
 * lie below the cut. The outer strings give the house, not what the roof leaves of it at the height of the cut.
 */

import { describe, expect, it } from 'vitest';
import type { Pt } from '../draft-types.js';
import { longerThanCut } from './cut-short.js';
import { planDimensions } from './plan.js';
import type { DimensionPlan, PlanPart } from './types.js';

const SETTINGS = { paperUnit: 0.1, textHeight: 0.25 };
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
/** A gable of 0.30 with a window of 1.00 in its middle; `whole`: how far the wall goes, from and to. */
const gable = (id: number, x: number, whole: [number, number] | null = [0, 10]): PlanPart[] => [
  { id, kind: 'wall', rings: [rect(x, 1.21, x + 0.3, 4.5), rect(x, 5.5, x + 0.3, 8.79)], ...(whole ? { body: rect(x, whole[0], x + 0.3, whole[1]) } : {}) },
  { id: id + 100, kind: 'window', rings: [rect(x + 0.1, 4.5, x + 0.2, 5.5)] },
];
const spansOf = (plan: DimensionPlan, kind: string): string[] => plan.strings.filter((s) => s.kind === kind).map((s) => s.points.slice(1).map((b, i) => Math.hypot(b.x - s.points[i].x, b.y - s.points[i].y).toFixed(2)).join(' ')).sort();

describe('the outer strings of an attic', () => {
  it('give the house on every side, and the windows from its corners', () => {
    const plan = planDimensions([...gable(1, 0), ...gable(2, 11.7)], SETTINGS);
    expect(spansOf(plan, 'overall')).toEqual(['10.00', '10.00', '12.00', '12.00']);
    expect(spansOf(plan, 'inner')).toEqual(['4.50 1.00 4.50', '4.50 1.00 4.50']);
  });

  it('give what is cut when the walls are no longer than that', () => {
    const plan = planDimensions([...gable(1, 0, null), ...gable(2, 11.7, null)], SETTINGS);
    expect(spansOf(plan, 'overall')).toEqual(['7.58', '7.58']);
  });

  it('give no length between two gables that do not end on one line', () => {
    const plan = planDimensions([...gable(1, 0), ...gable(2, 11.7, [-2, 12])], SETTINGS);
    expect(spansOf(plan, 'overall')).toEqual(['10.00', '14.00']);
  });

  it('stay with a partition between the gables', () => {
    const plan = planDimensions([...gable(1, 0), ...gable(2, 11.7), { id: 3, kind: 'wall', rings: [rect(0.3, 3, 11.7, 3.1)] }], SETTINGS);
    expect(spansOf(plan, 'overall')).toEqual(['10.00', '10.00', '12.00', '12.00']);
  });

  it('end at the corner of the building where a wall goes on below the cut past another: a terrace wall is not the house', () => {
    const front: PlanPart = { id: 1, kind: 'wall', rings: [rect(0, 0, 3, 0.3), rect(4, 0, 8, 0.3)], body: rect(0, 0, 11, 0.3) };
    const parts: PlanPart[] = [front, { id: 9, kind: 'window', rings: [rect(3, 0.1, 4, 0.2)] }, { id: 2, kind: 'wall', rings: [rect(0, 0.3, 0.3, 6)] }, { id: 3, kind: 'wall', rings: [rect(7.7, 0.3, 8, 6)] }, { id: 4, kind: 'wall', rings: [rect(0.3, 5.7, 7.7, 6)] }];
    expect(spansOf(planDimensions(parts, SETTINGS), 'overall')).toEqual(['8.00']);
  });

  it('read a wall at an angle along itself, and say nothing of one cut whole', () => {
    const turn = (p: Pt): Pt => ({ x: p.x * 0.8 - p.y * 0.6, y: p.x * 0.6 + p.y * 0.8 });
    const body = longerThanCut([rect(2, 0, 6, 0.3).map(turn)], rect(0, 0, 10, 0.3).map(turn))!;
    expect(Math.max(...body.flatMap((a) => body.map((b) => Math.hypot(a.x - b.x, a.y - b.y))))).toBeCloseTo(Math.hypot(10, 0.3), 3);
    expect(longerThanCut([rect(0, 0, 10, 0.3)], rect(0, 0, 10, 0.3))).toBeUndefined();
  });
});
