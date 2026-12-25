/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The strings of a facade stand beyond the balcony, canopy or steps in front of it, not across them. */

import { describe, expect, it } from 'vitest';
import type { Pt } from '../draft-types.js';
import { house } from './fixture.js';
import { planDimensions } from './plan.js';

const settings = { paperUnit: 0.1, textHeight: 0.25 };
const outline = (x0: number, y0: number, x1: number, y1: number): { a: Pt; b: Pt }[] => {
  const p = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  return p.map((a, i) => ({ a, b: p[(i + 1) % 4]! }));
};
const offsets = (lines: { a: Pt; b: Pt }[], side = -1) =>
  planDimensions(house(), { ...settings, lines }).strings.filter((s) => Math.round(s.outward.y) === side).map((s) => +s.offset.toFixed(3));

// The house's south face is at y = 0; the first string stands 2.0 out, the next ones 0.8 further. A figure takes 0.375.
describe('strings and what stands in front of a facade', () => {
  it('stand where they always do with nothing in front', () => {
    expect(offsets([])).toEqual([2, 2.8, 3.6]);
  });

  it('stand beyond a balcony the first one would cross, with space for its figures', () => {
    expect(offsets(outline(2, -2.2, 5, 0))).toEqual([2.575, 3.375, 4.175]);
    expect(offsets(outline(2, -2.2, 5, 0), 1)).toEqual(offsets([], 1));
  });

  it('stand beyond a canopy that ends where the figures would be, and stay for one that ends before them', () => {
    expect(offsets(outline(2, -1.8, 5, 0))).toEqual([2.175, 2.975, 3.775]);
    expect(offsets(outline(2, -1.5, 5, 0))).toEqual([2, 2.8, 3.6]);
  });

  it('stay for a line no place near is clear of: a section line, a path to the street', () => {
    expect(offsets([{ a: { x: 4, y: -4 }, b: { x: 4, y: 8 } }])).toEqual([2, 2.8, 3.6]);
    expect(offsets(outline(2, -12, 5, 0))).toEqual([2, 2.8, 3.6]);
  });
});
