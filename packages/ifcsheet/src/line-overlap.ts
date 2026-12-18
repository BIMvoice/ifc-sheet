/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A line drawn once, however many items of the drawing lie on it. A wall's seen line under its own cut line, two elements
 * sharing an edge, a roof's edge met by twenty rafters: before, each was its own stroke, so FZK's DXF held 787 extra copies
 * of identical segments (15% of its segments) and a seen or hidden line under a cut line hid its dash or colour.
 *
 * The lines are taken in rank order: a line restyled on its own (#189) first, then cut, seen, hidden, and the heavier pen
 * first within a kind. Each gives up what the lines before it on the same straight line already cover: a copy goes, a
 * line partly covered keeps what sticks out. The result is in the order given, so the pens come out as before.
 */

import type { ItemStyle, StyleItem } from './view-style.js';

/**
 * Drawing units (metres): 1 mm. A line whose ends lie closer than this to another line is on it, and a piece shorter than
 * this is dropped: 0.05 mm on paper at 1:20, under any pen.
 */
const TOL = 1e-3;
/** Along a line, any overlap longer than this counts: a curve's facets are shorter than `TOL`. */
const EPS = 1e-7;
/** Metres: the grid lines are found by. A line is listed in every cell it passes, at half-cell steps. */
const CELL = 0.25;
const RANK: Record<string, number> = { cut: 0, projection: 1, hidden: 2 };

export interface StyledLine<L> {
  item: L;
  style: ItemStyle;
}

type Span = readonly [number, number];
interface Line { sx: number; sy: number; ex: number; ey: number; ux: number; uy: number; len: number }

/**
 * The cells `l` passes; with `near`, the cells around them too: a drawing's lines sit on round coordinates, so one line drawn
 * twice lies across a cell's edge (x = 0 and x = -7.5e-9), and a short line can sit in a cell a long one crosses at a corner.
 */
function cellsOf(l: Line, near: boolean): string[] {
  const n = Math.ceil(l.len / (CELL / 2)) + 1;
  const keys = new Set<string>();
  for (let i = 0; i < n; i++) {
    const t = (i * l.len) / (n - 1);
    const cx = Math.floor((l.sx + l.ux * t) / CELL);
    const cy = Math.floor((l.sy + l.uy * t) / CELL);
    if (!near) { keys.add(`${cx}:${cy}`); continue; }
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) keys.add(`${cx + dx}:${cy + dy}`);
  }
  return [...keys];
}

/**
 * `a` and `b` are on one straight line: the shorter's ends lie within `TOL` of the longer's line. Their directions are not
 * compared: a drawing's lines come in single and double precision, so one curve facet drawn twice differs by 1e-7 m at its
 * ends, which turns a facet 2.6 mm long by 8e-5 rad, while its ends are the same place.
 */
function onOneLine(a: Line, b: Line): boolean {
  const [long, short] = a.len >= b.len ? [a, b] : [b, a];
  const off = (x: number, y: number) => Math.abs(long.ux * (y - long.sy) - long.uy * (x - long.sx));
  return off(short.sx, short.sy) < TOL && off(short.ex, short.ey) < TOL;
}

/** What is left of `[lo, hi]` once `covered` is taken away, pieces shorter than `TOL` dropped. */
function uncovered(lo: number, hi: number, covered: readonly Span[]): Span[] {
  let left: Span[] = [[lo, hi]];
  for (const [c0, c1] of covered) {
    const next: Span[] = [];
    for (const [a, b] of left) {
      if (c1 <= a + EPS || c0 >= b - EPS) { next.push([a, b]); continue; }
      if (c0 - a >= TOL) next.push([a, c0]);
      if (b - c1 >= TOL) next.push([c1, b]);
    }
    left = next;
    if (!left.length) break;
  }
  return left;
}

/** `lines` with what lies on a line before them in rank taken away; a line the view does not draw is passed on as it is. */
export function withoutOverlaps<L extends StyleItem>(lines: readonly StyledLine<L>[]): StyledLine<L>[] {
  const geo: (Line | null)[] = lines.map(({ item, style }) => {
    const e = item.line;
    // A line the view does not draw is passed on as it is and covers nothing.
    if (!e || !style.visible) return null;
    const len = Math.hypot(e.end.x - e.start.x, e.end.y - e.start.y);
    return len < EPS ? null : { sx: e.start.x, sy: e.start.y, ex: e.end.x, ey: e.end.y, ux: (e.end.x - e.start.x) / len, uy: (e.end.y - e.start.y) / len, len };
  });
  const order = lines.map((_, i) => i).sort((i, j) => {
    const a = lines[i].style;
    const b = lines[j].style;
    return (a.restyled ? 0 : 1) - (b.restyled ? 0 : 1) || (RANK[a.kind] ?? 1) - (RANK[b.kind] ?? 1) || b.weight - a.weight || i - j;
  });
  const grid = new Map<string, Line[]>();
  const pieces: StyledLine<L>[][] = lines.map((l) => [l]);
  for (const i of order) {
    const g = geo[i];
    if (!g) continue;
    // What the lines kept so far cover of this one, measured along it from its start.
    const spans: Span[] = [];
    const met = new Set<Line>();
    for (const cell of cellsOf(g, true)) {
      for (const k of grid.get(cell) ?? []) {
        if (met.has(k)) continue;
        met.add(k);
        if (!onOneLine(g, k)) continue;
        const t0 = g.ux * (k.sx - g.sx) + g.uy * (k.sy - g.sy);
        const t1 = g.ux * (k.ex - g.sx) + g.uy * (k.ey - g.sy);
        spans.push([Math.min(t0, t1), Math.max(t0, t1)]);
      }
    }
    for (const cell of cellsOf(g, false)) {
      const listed = grid.get(cell);
      if (listed) listed.push(g); else grid.set(cell, [g]);
    }
    if (!spans.length) continue;
    const left = uncovered(0, g.len, spans);
    if (left.length === 1 && left[0][0] === 0 && left[0][1] === g.len) continue;
    const { item, style } = lines[i];
    const at = (t: number) => ({ x: g.sx + g.ux * t, y: g.sy + g.uy * t });
    pieces[i] = left.map(([a, b]) => ({ item: { ...item, line: { start: at(a), end: at(b) } }, style }));
  }
  return pieces.flat();
}
