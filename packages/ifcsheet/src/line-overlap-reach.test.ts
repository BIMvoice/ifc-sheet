/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The door and window symbols give way to the lines of the drawing they lie on (`shapesOffLines`), and only the lines their searches
 * can meet are now listed in the grid they search (`reachOf`): on an elevation, the lines away from its doors and windows were each
 * made a line and listed for nothing. The rule that keeps the symbols as they were: the answer is yes for every line a search can
 * meet, that is every line listed in a cell beside a cell the searched line passes, to the far corner of that cell and across a
 * cell's edge from it. The symbols themselves are pinned on a large drawing in `line-overlap.large.test.ts`, taken before this change.
 */

import { describe, expect, it } from 'vitest';
import type { DraftShape } from './draft-types.js';
import { lineOf, reachOf, type Line } from './line-overlap-grid.js';
import { shapesOffLines, type CoverLine } from './line-overlap.js';

const p = (x: number, y: number) => ({ x, y });
const searched = (ax: number, ay: number, bx: number, by: number): Line => {
  const g = lineOf(p(ax, ay), p(bx, by));
  if (!g) throw new Error('a searched line has two ends');
  return g;
};

describe('which lines a symbol\'s search can meet (reachOf)', () => {
  it('says yes for a line listed in any cell beside the searched line\'s, to that cell\'s far corner', () => {
    // The searched line lies in the cell (0, 0), a quarter of a metre a side; its search reads the cells (-1, -1) to (1, 1).
    const reach = reachOf([searched(0.01, 0.01, 0.02, 0.01)]);
    expect(reach(p(0.49, 0.49), p(0.495, 0.495))).toBe(true);
    expect(reach(p(-0.24, -0.24), p(-0.245, -0.2))).toBe(true);
    expect(reach(p(0.49, -0.24), p(0.49, -0.245))).toBe(true);
  });

  it('says yes for a long line passing near, though both its ends are far', () => {
    const reach = reachOf([searched(10, 10, 10.5, 10)]);
    expect(reach(p(0, 10.2), p(20, 10.2))).toBe(true);
    expect(reach(p(10.2, 0), p(10.2, 30))).toBe(true);
  });

  it('says no for a line far from every searched line, for one that is not a number, and for any when none is searched', () => {
    const reach = reachOf([searched(0, 0, 1, 0), searched(3, 3, 3, 4)]);
    expect(reach(p(6, 6), p(7, 6))).toBe(false);
    expect(reach(p(0, 3), p(1, 3))).toBe(false);
    expect(reach(p(NaN, 0), p(1, 0))).toBe(false);
    expect(reachOf([])(p(0, 0), p(1, 0))).toBe(false);
  });

  it('maps searches kilometres apart in coarser boxes, and still says yes beside each of them', () => {
    const reach = reachOf([searched(0, 0, 0.5, 0), searched(5000, 3000, 5000, 3001)]);
    expect(reach(p(5000.49, 3001.49), p(5000.6, 3001.6))).toBe(true);
    expect(reach(p(0.74, 0.49), p(0.8, 0.6))).toBe(true);
    expect(reach(p(2500, 1500), p(2501, 1500))).toBe(false);
  });
});

describe('door and window symbols on the lines near them (shapesOffLines)', () => {
  const thin = (ax: number, ay: number, bx: number, by: number): DraftShape => ({ type: 'line', a: p(ax, ay), b: p(bx, by) });
  const cover = (ax: number, ay: number, bx: number, by: number, cut: boolean): CoverLine => ({ start: p(ax, ay), end: p(bx, by), cut });

  it('gives way to a wall line a hair across a cell\'s edge from it, as two copies of one line lie', () => {
    const [s] = shapesOffLines([{ heavy: [], thin: [thin(0, 0.1, 0, 0.9)] }], [cover(-7.5e-9, -1, -7.5e-9, 2, false)]);
    expect(s.thin).toEqual([]);
  });

  it('takes the same off a symbol with any number of lines far from it', () => {
    const symbols = [{ heavy: [thin(0, 0, 1, 0)], thin: [thin(0, 0, 0, 1), thin(0.2, 0, 0.8, 0)] }];
    const near = [cover(-1, 0, 0.4, 0, true), cover(0, 0.5, 0, 3, false)];
    const far = Array.from({ length: 2_000 }, (_, i) => cover(50 + (i % 40), 20 + Math.floor(i / 40) * 0.04, 52 + (i % 40), 20 + Math.floor(i / 40) * 0.04, i % 3 === 0));
    const alone = shapesOffLines(symbols, near);
    expect(shapesOffLines(symbols, [...far.slice(0, 1_000), ...near, ...far.slice(1_000)])).toEqual(alone);
    // The cut line covers the heavy line's start, the seen line the thin line's top half and nothing of the heavy line.
    expect(alone[0].heavy).toEqual([{ type: 'line', a: p(0.4, 0), b: p(1, 0) }]);
  });
});
