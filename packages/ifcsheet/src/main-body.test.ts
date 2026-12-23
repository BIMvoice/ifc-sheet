/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import { mainBodyOf } from './main-body.js';
import type { BoundingBox3D } from './entity-bounds.js';

const box = (x0: number, z0: number, x1: number, z1: number, y1 = 3): BoundingBox3D => ({ min: { x: x0, y: 0, z: z0 }, max: { x: x1, y: y1, z: z1 } });

describe('mainBodyOf', () => {
  it('nothing in, nothing out', () => expect(mainBodyOf([])).toBeNull());

  it('is the whole box when everything is part of the building', () => {
    const r = mainBodyOf([box(0, 0, 10, 10), box(10, 0, 20, 10), box(5, 5, 8, 8)]);
    expect(r).toEqual({ bounds: box(0, 0, 20, 10), left: [] });
  });

  it('leaves out a stray element far from the building', () => {
    // The house and a 1.8 m marker 30 m away: the box is the house.
    const r = mainBodyOf([box(3, -9, 9, -3, 6), box(4, -8, 6, -6, 2), box(-29.8, 13.2, -28, 15, 1)]);
    expect(r).toEqual({ bounds: box(3, -9, 9, -3, 6), left: [2] });
  });

  it('follows elements that chain from the largest one, however far the chain runs', () => {
    const r = mainBodyOf([box(0, 0, 8, 8), box(14, 0, 22, 8), box(28, 0, 36, 8)]);
    expect(r?.left).toEqual([]);
    expect(r?.bounds.max.x).toBe(36);
  });

  it('a different gap changes what is left out', () => {
    const boxes = [box(0, 0, 10, 10), box(25, 0, 30, 5)];
    expect(mainBodyOf(boxes, 10)?.left).toEqual([1]);
    expect(mainBodyOf(boxes, 20)?.left).toEqual([]);
  });
});
