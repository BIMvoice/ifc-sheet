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

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { DraftShape, Pt } from './draft-types.js';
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

function lineOf(a: Pt, b: Pt): Line | null {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return len < EPS ? null : { sx: a.x, sy: a.y, ex: b.x, ey: b.y, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len, len };
}

type Grid = Map<string, Line[]>;

function register(grid: Grid, g: Line): void {
  for (const cell of cellsOf(g, false)) {
    const listed = grid.get(cell);
    if (listed) listed.push(g); else grid.set(cell, [g]);
  }
}

/** What the lines in `grid` cover of `g`, measured along it from its start. */
function coveredSpans(grid: Grid, g: Line): Span[] {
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
  return spans;
}

const whole = (left: readonly Span[], g: Line): boolean => left.length === 1 && left[0][0] === 0 && left[0][1] === g.len;
const pointAt = (g: Line, t: number): Pt => ({ x: g.sx + g.ux * t, y: g.sy + g.uy * t });

/** `lines` with what lies on a line before them in rank taken away; a line the view does not draw is passed on as it is. */
export function withoutOverlaps<L extends StyleItem>(lines: readonly StyledLine<L>[]): StyledLine<L>[] {
  const geo: (Line | null)[] = lines.map(({ item, style }) => {
    const e = item.line;
    // A line the view does not draw is passed on as it is and covers nothing.
    return e && style.visible ? lineOf(e.start, e.end) : null;
  });
  const order = lines.map((_, i) => i).sort((i, j) => {
    const a = lines[i].style;
    const b = lines[j].style;
    return (a.restyled ? 0 : 1) - (b.restyled ? 0 : 1) || (RANK[a.kind] ?? 1) - (RANK[b.kind] ?? 1) || b.weight - a.weight || i - j;
  });
  const grid: Grid = new Map();
  const pieces: StyledLine<L>[][] = lines.map((l) => [l]);
  for (const i of order) {
    const g = geo[i];
    if (!g) continue;
    // What the lines kept so far cover of this one.
    const spans = coveredSpans(grid, g);
    register(grid, g);
    if (!spans.length) continue;
    const left = uncovered(0, g.len, spans);
    if (whole(left, g)) continue;
    const { item, style } = lines[i];
    pieces[i] = left.map(([a, b]) => ({ item: { ...item, line: { start: pointAt(g, a), end: pointAt(g, b) } }, style }));
  }
  return pieces.flat();
}

/** A straight segment of a drawing the symbols give way to: its ends, and whether it is a cut line (else a seen one). */
export interface CoverLine { start: Pt; end: Pt; cut: boolean }

/** The shapes of the door and window symbols of a view, by pen: the heavy ones (cut pen) and the thin ones. */
export interface SymbolShapes { heavy: DraftShape[]; thin: DraftShape[] }

/**
 * The symbols' shapes without what lies on a line of the drawing, or on a symbol's line before them (#1111's rule, for the
 * symbols): a door's jamb drawn by its symbol on the wall's cut line, a window's sill on the wall's seen line. A heavy shape
 * (the cut pen) gives way to a cut line only, a thin one (the hatch pen, the thinnest) to any; the heavy shapes are taken
 * first, so a thin line on a heavy one goes too. A shape nothing lies on is kept as it is; one partly covered becomes the
 * straight pieces left of it. A closed outline, a frame, is kept whole even where it lies on a wall line: in a DXF by element it
 * is the window's or door's one object on its own layer, and a frame broken into loose lines is worse than a thin line under a
 * heavier one. No straight line lies on an arc or a circle: one is kept whole, unless a symbol before it
 * drew the same one (two doors drawn at one place swing on one arc).
 */
export function shapesOffLines(symbols: readonly SymbolShapes[], lines: readonly CoverLine[]): SymbolShapes[] {
  const cut: Grid = new Map();
  const any: Grid = new Map();
  for (const l of lines) {
    const g = lineOf(l.start, l.end);
    if (!g) continue;
    register(any, g);
    if (l.cut) register(cut, g);
  }
  const curves = new Set<string>();
  const mm = (v: number) => Math.round(v / TOL);
  const off = (shapes: readonly DraftShape[], grid: Grid, heavy: boolean): DraftShape[] => shapes.flatMap((shape): DraftShape[] => {
    if (shape.type === 'arc' || shape.type === 'circle') {
      // An arc by the points of its ends and middle (counter-clockwise from its start), so angles a turn apart are one arc.
      const sweep = shape.type === 'arc' ? (((shape.end - shape.start) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : 0;
      const ends = shape.type === 'arc' ? [shape.start, shape.start + sweep / 2, shape.end].map((a) => `${mm(shape.c.x + shape.r * Math.cos(a))},${mm(shape.c.y + shape.r * Math.sin(a))}`).join('|') : '';
      const key = `${mm(shape.c.x)},${mm(shape.c.y)},${mm(shape.r)}|${ends}`;
      if (curves.has(key)) return [];
      curves.add(key);
      return [shape];
    }
    const segs = segmentsOf(shape);
    // A closed outline (a window's or door's frame) is one object on its layer in a DXF: it is kept whole, and covers what comes after it.
    if (shape.type === 'polyline' && shape.closed) {
      for (const g of segs) { register(any, g); if (heavy) register(cut, g); }
      return [shape];
    }
    const lefts = segs.map((g) => uncovered(0, g.len, coveredSpans(grid, g)));
    // What is kept covers the shapes after it: a heavy shape is in the cut pen.
    for (const g of segs) { register(any, g); if (heavy) register(cut, g); }
    if (lefts.every((left, i) => whole(left, segs[i]))) return [shape];
    return segs.flatMap((g, i) => lefts[i].map(([a, b]): DraftShape => ({ type: 'line', a: pointAt(g, a), b: pointAt(g, b) })));
  });
  const heavy = symbols.map((s) => off(s.heavy, cut, true));
  return symbols.map((s, i) => ({ heavy: heavy[i], thin: off(s.thin, any, false) }));
}

/** The straight segments of shapes: a line, a polyline's sides; an arc or a circle has none. */
function segmentsOf(shape: DraftShape): Line[] {
  const pts = shape.type === 'line' ? [shape.a, shape.b] : shape.type === 'polyline' ? (shape.closed ? [...shape.pts, shape.pts[0]] : shape.pts) : [];
  const out: Line[] = [];
  for (let i = 1; i < pts.length; i++) { const g = lineOf(pts[i - 1], pts[i]); if (g) out.push(g); }
  return out;
}

/**
 * `drawing` without what of its hidden lines lies on a solid line of the door and window symbols: the symbol draws that
 * edge as seen, so the dashed line under it goes (a door's frame over a hidden edge of the slab, on the school's plan).
 */
export function withoutHiddenOnShapes<D extends Pick<Drawing2D, 'lines'>>(drawing: D, shapes: readonly DraftShape[]): D {
  const grid: Grid = new Map();
  for (const shape of shapes) for (const g of segmentsOf(shape)) register(grid, g);
  if (!grid.size) return drawing;
  let changed = false;
  const lines = drawing.lines.flatMap((l) => {
    if (l.visibility !== 'hidden' && l.category !== 'hidden') return [l];
    const g = lineOf(l.line.start, l.line.end);
    if (!g) return [l];
    const spans = coveredSpans(grid, g);
    if (!spans.length) return [l];
    const left = uncovered(0, g.len, spans);
    if (whole(left, g)) return [l];
    changed = true;
    return left.map(([a, b]) => ({ ...l, line: { start: pointAt(g, a), end: pointAt(g, b) } }));
  });
  return changed ? { ...drawing, lines } : drawing;
}
