/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The axis a door's symbol runs along (`door-axis.ts`): its wall's, else its placement's X, else its footprint's rectangle. */

import { describe, expect, it } from 'vitest';
import { doorAxis, rectAlong } from './door-axis.js';
import { minAreaRect } from './opening-symbols.js';

// A sliding door's footprint as FZK-Haus's terrace door has it: two panels 1 m wide, one at each face of a 0.2 m deep frame.
const staggered = [
  { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.05 }, { x: 0, y: 0.05 },
  { x: 1, y: 0.15 }, { x: 2, y: 0.15 }, { x: 2, y: 0.2 }, { x: 1, y: 0.2 },
];
const wall = { c: { x: 1, y: 0.1 }, u: { x: 1, y: 0 }, n: { x: 0, y: 1 }, width: 6, depth: 0.3 };

describe('the axis of a door\'s symbol', () => {
  it('turns a staggered footprint\'s tightest rectangle against the wall: the defect it corrects', () => {
    const read = minAreaRect(staggered)!;
    expect(Math.abs(read.u.y)).toBeGreaterThan(0.01);
  });

  it('runs along the host wall, the rectangle round the whole footprint', () => {
    const read = minAreaRect(staggered)!;
    const axis = doorAxis(read, wall, { x: 0.9, y: 0.1 })!;
    expect(axis).toEqual(wall.u);
    const r = rectAlong(staggered, axis)!;
    expect([r.width, r.depth, r.c.x, r.c.y, r.u.y]).toEqual([2, 0.2, 1, 0.1, 0]);
  });

  it('falls back to the placement\'s X when the wall is no straight band, and to nothing without either', () => {
    const read = minAreaRect(staggered)!;
    expect(doorAxis(read, { ...wall, depth: 3, width: 4 }, { x: 0, y: -2 })).toBeNull(); // the placement's X runs across the door
    expect(doorAxis(read, { ...wall, depth: 3, width: 4 }, { x: 2, y: 0 })).toEqual({ x: 1, y: 0 });
    expect(doorAxis(read, null, null)).toBeNull();
  });

  it('takes no axis turned far from the footprint: a wall found wrongly', () => {
    const read = minAreaRect(staggered)!;
    expect(doorAxis(read, { ...wall, u: { x: Math.SQRT1_2, y: Math.SQRT1_2 }, n: { x: -Math.SQRT1_2, y: Math.SQRT1_2 } }, null)).toBeNull();
  });
});
