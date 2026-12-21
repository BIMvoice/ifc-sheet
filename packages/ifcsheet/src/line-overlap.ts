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
interface Line { sx: number; sy: number; ex: number; ey: number; ux: number; uy: number; len: number; bin: number; seq: number; seen: number }

/**
 * The grid by cell: a column per `cx`, a cell per `cy` in it. Both indices are small integers, so neither lookup makes
 * anything; a key made of the two was a heap number (or a string, far from the origin) per cell visited, and on a large model
 * the cells a line's search visits came to millions, most of them empty. A cell's lines are listed by direction bin
 * (`binOf`), each list in the order the lines were registered.
 */
interface Cell {
  lists: (Line[] | undefined)[];
  /** The last walk (`nextVisit`) that met this cell, so a walk takes each cell once, where it first meets it. */
  visit: number;
}
type Grid = Map<number, Map<number, Cell>>;

let nextVisit = 0;

/**
 * Scratch for `cellsOf`, reused by every call rather than made anew for each of a large set's millions of lines: its answer is
 * read before the next call, which overwrites it.
 */
const cellList: Cell[] = [];

/**
 * The cells of `grid` that `l` passes, each once, in the order the walk first meets them; with `near`, the cells around them
 * too: a drawing's lines sit on round coordinates, so one line drawn twice lies across a cell's edge (x = 0 and x = -7.5e-9),
 * and a short line can sit in a cell a long one crosses at a corner. With `make`, a cell the grid lacks is made; without, it
 * is passed over, as it holds no line. How many cells, in `cellList`.
 */
function cellsOf(grid: Grid, l: Line, near: boolean, make: boolean): number {
  const steps = Math.ceil(l.len / (CELL / 2)) + 1;
  const visit = nextVisit++;
  const reach = near ? 1 : 0;
  let count = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i * l.len) / (steps - 1);
    const cx = Math.floor((l.sx + l.ux * t) / CELL);
    const cy = Math.floor((l.sy + l.uy * t) / CELL);
    for (let dx = -reach; dx <= reach; dx++) {
      let column = grid.get(cx + dx);
      if (!column) {
        if (!make) continue;
        grid.set(cx + dx, (column = new Map()));
      }
      for (let dy = -reach; dy <= reach; dy++) {
        let cell = column.get(cy + dy);
        if (!cell) {
          if (!make) continue;
          column.set(cy + dy, (cell = { lists: new Array<Line[] | undefined>(BINS + 1), visit: -1 }));
        }
        if (cell.visit === visit) continue;
        cell.visit = visit;
        cellList[count++] = cell;
      }
    }
  }
  return count;
}

/**
 * `a` and `b` are on one straight line: the shorter's ends lie within `TOL` of the longer's line. Their directions are not
 * compared: a drawing's lines come in single and double precision, so one curve facet drawn twice differs by 1e-7 m at its
 * ends, which turns a facet 2.6 mm long by 8e-5 rad, while its ends are the same place.
 */
function onOneLine(a: Line, b: Line): boolean {
  // Written out rather than through a pair and a closure: this runs for every line a search meets, and those made garbage.
  const long = a.len >= b.len ? a : b;
  const short = long === a ? b : a;
  return Math.abs(long.ux * (short.sy - long.sy) - long.uy * (short.sx - long.sx)) < TOL
    && Math.abs(long.ux * (short.ey - long.sy) - long.uy * (short.ex - long.sx)) < TOL;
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

/**
 * The lines of a cell are listed by direction too, in `BINS` bins over half a turn, so a line meets only the lines that can lie on
 * it rather than every line crossing it: on a large model's elevations, thousands of lines at right angles, which made the merge a
 * third of the set's time. Two lines on one line differ in direction by at most asin(2 * TOL / the shorter's length), 0.167 rad
 * for a line `SHORT` long, under a bin's width (pi / 16, 0.196 rad): such a line is in its own bin or the next. A shorter line
 * can point anywhere: it is listed apart (`BINS`) and met by every line, and meets every line itself. Curved faces are drawn in
 * facets a few centimetres long, so `SHORT` is as small as that bound allows: at 5 cm, half of that model's lines met every line.
 */
const BINS = 16;
const SHORT = 0.012;
function binOf(ux: number, uy: number, len: number): number {
  if (len < SHORT) return BINS;
  const angle = Math.atan2(uy, ux);
  const half = angle < 0 ? angle + Math.PI : angle;
  return Math.min(BINS - 1, Math.floor((half / Math.PI) * BINS));
}

let nextSeq = 0;
let nextQuery = 0;

function lineOf(a: Pt, b: Pt): Line | null {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < EPS) return null;
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  return { sx: a.x, sy: a.y, ex: b.x, ey: b.y, ux, uy, len, bin: binOf(ux, uy, len), seq: -1, seen: -1 };
}

function register(grid: Grid, g: Line): void {
  // Its place in registration order, once: a line registered in two grids (`shapesOffLines`) keeps one.
  if (g.seq < 0) g.seq = nextSeq++;
  const count = cellsOf(grid, g, false, true);
  for (let c = 0; c < count; c++) {
    const lists = cellList[c].lists;
    const listed = lists[g.bin];
    if (listed) listed.push(g); else lists[g.bin] = [g];
  }
}

/** Scratch for `coveredSpans`: the lists of a cell it reads, and how far it has read each. */
const heads: Line[][] = [];
const at: number[] = [];

/** `list` into `heads` at `n` when it holds a line; how many lists then. */
function take(list: Line[] | undefined, n: number): number {
  if (!list?.length) return n;
  heads[n] = list;
  at[n] = 0;
  return n + 1;
}

/** The lists of a cell whose lines can lie on `g` (`binOf`) into `heads`; how many. */
function listsFor(lists: readonly (Line[] | undefined)[], g: Line): number {
  let n = 0;
  if (g.bin === BINS) for (let b = 0; b <= BINS; b++) n = take(lists[b], n);
  else { n = take(lists[(g.bin + BINS - 1) % BINS], n); n = take(lists[g.bin], n); n = take(lists[(g.bin + 1) % BINS], n); n = take(lists[BINS], n); }
  return n;
}

/** What the lines in `grid` cover of `g`, measured along it from its start. */
function coveredSpans(grid: Grid, g: Line): Span[] {
  const spans: Span[] = [];
  const query = nextQuery++;
  const count = cellsOf(grid, g, true, false);
  for (let c = 0; c < count; c++) {
    const n = listsFor(cellList[c].lists, g);
    // The lines of those lists in the order they were registered, as the cell's one list gave them before.
    for (;;) {
      let pick = -1;
      for (let i = 0; i < n; i++) if (at[i] < heads[i].length && (pick < 0 || heads[i][at[i]].seq < heads[pick][at[pick]].seq)) pick = i;
      if (pick < 0) break;
      const k = heads[pick][at[pick]++];
      if (k.seen === query) continue;
      k.seen = query;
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
