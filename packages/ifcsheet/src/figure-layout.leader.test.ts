/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The leader of a moved figure and the figures beside it: a thin wall layer next to a short span (0.05 | 0.35 | 0.05) sends both figures
 * off the line, and the leader of one ran flat over the top of the other, clear of its digits by less than the eye tells apart.
 */

import { describe, expect, it } from 'vitest';
import { clipSegment } from './clip.js';
import { figureSpace, layoutFacade, type FacadeString, type FigureOptions } from './figure-layout.js';

/** The room of a line of text over its digits, in text heights: the text is one height tall, its digits 0.72. */
const OVER = 0.28;

describe('the leader of a moved figure', () => {
  it('runs clear of the figures beside it, their full text height, where there is a place for it', () => {
    let moved = 0;
    for (const sigma of [1, -1] as const) for (const first of [0.05, 0.1, 0.12]) for (const span of [0.05, 0.1, 0.2, 0.3]) for (const next of [0.05, 0.3]) {
      const o: FigureOptions = { height: 0.25, sigma, over: 0.15 };
      const points = [0, 1.6, first, span, 0.05, next, 1.6, 0.1].reduce<number[]>((at, d) => [...at, (at.at(-1) ?? 0) + d], []);
      const s: FacadeString = { points, offset: 2, widths: points.slice(1).map(() => 0.5) };
      const places = layoutFacade([s], o);
      const { glyphs, leaders } = figureSpace([s], places, o);
      moved += leaders.length;
      const full = glyphs.map((b) => (sigma > 0 ? { ...b, v1: b.v1 + OVER * o.height } : { ...b, v0: b.v0 - OVER * o.height }));
      // A leader ends at its own figure; the others it keeps off.
      const owner = places[0]!.flatMap((p, i) => (p.lift !== 0 || p.du !== 0 ? [i] : []));
      const struck = leaders.flatMap((l, n) => full.filter((b, i) => i !== owner[n] && l.some((g) => clipSegment(g.a, g.b, { x: b.u0, y: b.v0, w: b.u1 - b.u0, h: b.v1 - b.v0 }) !== null)));
      expect(struck, `${first} | ${span} | 0.05 | ${next}, sigma ${sigma}`).toEqual([]);
    }
    expect(moved).toBeGreaterThan(50);
  });
});
