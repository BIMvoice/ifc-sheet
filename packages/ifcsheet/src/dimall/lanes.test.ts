/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The strings of two facades on one side of a building: never on one line where they run beside each other, and none
 * that only repeats another. The plan is a block whose north front opens in a recess.
 */

import { describe, expect, it } from 'vitest';
import type { Pt } from '../draft-types.js';
import { freeLine, repeats } from './lanes.js';
import { ringOfBox } from './outline.js';
import { planDimensions } from './plan.js';
import type { PlannedString, PlanPart } from './types.js';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => ringOfBox({ x0, y0, x1, y1 });
const wall = (id: number, ring: Pt[]): PlanPart => ({ id, kind: 'wall', rings: [ring] });
const window = (id: number, ring: Pt[]): PlanPart => ({ id, kind: 'window', rings: [ring] });

/** 12 x 8 m, a recess `deep` metres deep between x = 3 and x = 9 of the north face with a window behind it, and a window in the front beside it. */
const recessed = (deep: number): PlanPart[] => {
  const back = 8 - deep;
  return [
    wall(1, box(0, 0, 12, 0.3)), wall(2, box(11.7, 0.3, 12, 7.7)), wall(3, box(0, 0.3, 0.3, 7.7)),
    wall(4, box(0, 7.7, 3, 8)), wall(5, box(9, 7.7, 12, 8)),
    wall(6, box(2.7, back - 0.3, 3, 7.7)), wall(7, box(9, back - 0.3, 9.3, 7.7)),
    wall(8, box(3, back - 0.3, 9, back)), wall(9, box(5.9, 3, 6.1, back - 0.3)),
    window(10, box(4, back - 0.3, 5.5, back)), window(11, box(1, 7.7, 2, 8)),
  ];
};
const north = (parts: PlanPart[]): (PlannedString & { line: number })[] =>
  planDimensions(parts, { textHeight: 0.25, paperUnit: 0.1 }).strings.filter((s) => s.outward.y > 0.5).map((s) => ({ ...s, line: s.points[0].y + s.offset }));

describe('the strings of a side', () => {
  it.each([0.6, 0.8, 1, 1.6])('stand a step apart, the recess inside the front it opens in (%s m deep)', (deep) => {
    const strings = north(recessed(deep));
    expect(new Set(strings.map((s) => s.points[0].y.toFixed(2))).size).toBe(2);
    const lines = strings.map((s) => s.line).sort((a, b) => a - b);
    for (let i = 1; i < lines.length; i++) expect(lines[i] - lines[i - 1]).toBeGreaterThan(0.8 - 1e-6);
    const [front, recess] = [8, 8 - deep].map((y) => strings.filter((s) => Math.abs(s.points[0].y - y) < 0.01).map((s) => s.line));
    expect(Math.max(...recess)).toBeLessThan(Math.min(...front));
    expect(Math.min(...recess)).toBeCloseTo(8 - deep + 2, 6);
  });

  it('keep the lines they have where none is in the way', () => {
    // 3 m deep: the strings of the recess start at 7, those of the front at 10.
    expect(north(recessed(3)).map((s) => s.line.toFixed(2)).sort((a, b) => Number(a) - Number(b))).toEqual(['7.00', '7.80', '8.60', '10.00', '10.80', '11.60']);
  });
});

describe('freeLine', () => {
  const taken = [{ points: [0, 5], line: 2 }, { points: [0, 5], line: 2.8 }];

  it('moves a string out past every one it runs beside, and leaves one that follows them on their line', () => {
    expect(freeLine(taken, [1, 4], 2.025, 0.8)).toBeCloseTo(3.6, 9);
    expect(freeLine(taken, [1, 4], 3.6, 0.8)).toBe(3.6);
    expect(freeLine(taken, [5, 9], 2, 0.8)).toBe(2);
  });

  it('tells a repeat only among the strings that were in the way, point for point', () => {
    expect(repeats(taken, [0, 5], 2.025, 3.6, 0.8)).toBe(true);
    expect(repeats(taken, [0, 4.99], 2.025, 3.6, 0.8)).toBe(false);
    expect(repeats(taken, [0, 2, 5], 2.025, 3.6, 0.8)).toBe(false);
    expect(repeats(taken, [0, 5], 8, 8, 0.8)).toBe(false);
  });
});
