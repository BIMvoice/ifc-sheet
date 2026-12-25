/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The figures of a building's sides, laid out so that each side knows of the others. In an inner corner (an L, a courtyard's
 * mouth, a terrace between two wings) the strings of two sides cross: the lines may, but a figure of one printed on a line or a
 * figure of the other cannot be read. Each side is laid out in its own frame (`figure-layout.ts`) clear of the lines of the
 * others; then the sides that have others near are laid out again, one after the other, clear of the figures and leaders those
 * have by then. A side with nothing of another near it is laid out as if it were alone. Pure.
 */

import type { Pt } from '../draft-types.js';
import { figureSpace, layoutFacade, lineBoxes, type FacadeString, type FigureBox, type FigureOptions, type FigurePlace, type FigureSpace } from '../figure-layout.js';
import type { FacadeFrame } from './avoid.js';

export interface Side {
  frame: FacadeFrame;
  strings: readonly FacadeString[];
  options: FigureOptions;
}

/** How far past its strings a side may send a figure, in widths of its widest figure and in text heights: farther, nothing of another side matters to it. */
const REACH_WIDTHS = 5;
const REACH_HEIGHTS = 5;

const hits = (a: FigureBox, b: FigureBox) => a.u0 < b.u1 && b.u0 < a.u1 && a.v0 < b.v1 && b.v0 < a.v1;

/** A point of one side's frame in another's. */
const between = (from: FacadeFrame, to: FacadeFrame) => (u: number, v: number): Pt => {
  const x = from.along.x * u + from.outward.x * (v + from.face), y = from.along.y * u + from.outward.y * (v + from.face);
  return { x: x * to.along.x + y * to.along.y, y: x * to.outward.x + y * to.outward.y - to.face };
};

const boxIn = (map: (u: number, v: number) => Pt, b: FigureBox): FigureBox => {
  const c = [map(b.u0, b.v0), map(b.u1, b.v0), map(b.u1, b.v1), map(b.u0, b.v1)];
  return { u0: Math.min(...c.map((p) => p.x)), u1: Math.max(...c.map((p) => p.x)), v0: Math.min(...c.map((p) => p.y)), v1: Math.max(...c.map((p) => p.y)) };
};

/** Where the figures of a side can go. */
function regionOf(side: Side, lines: readonly FigureBox[]): FigureBox {
  const grow = REACH_WIDTHS * Math.max(0, ...side.strings.flatMap((s) => s.widths)) + REACH_HEIGHTS * side.options.height;
  return { u0: Math.min(...lines.map((b) => b.u0)) - grow, u1: Math.max(...lines.map((b) => b.u1)) + grow, v0: Math.min(...lines.map((b) => b.v0)) - grow, v1: Math.max(...lines.map((b) => b.v1)) + grow };
}

/** The places of the figures of every side, as `layoutFacade` gives them for each. */
export function layoutSides(sides: readonly Side[]): FigurePlace[][][] {
  if (sides.length < 2) return sides.map((s) => layoutFacade(s.strings, s.options));
  const lines = sides.map((s) => lineBoxes(s.strings, s.options));
  const regions = sides.map((s, i) => regionOf(s, lines[i]));
  // The lines of the other sides that come near each side, in its frame.
  const crossing = sides.map((s, i) => sides.flatMap((o, j) => {
    if (i === j) return [];
    const map = between(o.frame, s.frame);
    return lines[j].map((b) => boxIn(map, b)).filter((b) => hits(b, regions[i]));
  }));
  const optionsOf = (i: number): FigureOptions => (crossing[i].length === 0 ? sides[i].options : { ...sides[i].options, obstacles: [...(sides[i].options.obstacles ?? []), ...crossing[i]] });
  const places = sides.map((s, i) => layoutFacade(s.strings, optionsOf(i)));
  const spaces = sides.map((s, i) => figureSpace(s.strings, places[i], s.options));
  sides.forEach((s, i) => {
    const standing: FigureSpace = { glyphs: [], leaders: [] };
    sides.forEach((o, j) => {
      if (i === j) return;
      const map = between(o.frame, s.frame);
      standing.glyphs.push(...spaces[j].glyphs.map((b) => boxIn(map, b)).filter((b) => hits(b, regions[i])));
      standing.leaders.push(...spaces[j].leaders.map((l) => l.map((g) => ({ a: map(g.a.x, g.a.y), b: map(g.b.x, g.b.y) })))
        .filter((l) => l.some((g) => hits({ u0: Math.min(g.a.x, g.b.x), u1: Math.max(g.a.x, g.b.x), v0: Math.min(g.a.y, g.b.y), v1: Math.max(g.a.y, g.b.y) }, regions[i]))));
    });
    if (standing.glyphs.length === 0 && standing.leaders.length === 0) return;
    places[i] = layoutFacade(s.strings, { ...optionsOf(i), standing });
    spaces[i] = figureSpace(s.strings, places[i], s.options);
  });
  return places;
}
