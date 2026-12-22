/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How the merge of lines on one line (`line-overlap.ts`) finds what lies on a line: a grid of cells, each listing its lines by
 * direction, and the spans the lines found cover. It holds numbers only, no styles and no drawing, so the merge's numeric core
 * (`line-overlap-plan.ts`) runs on it in a worker as it does on the page, and the two cannot differ.
 */

import type { Pt } from './draft-types.js';

/**
 * Drawing units (metres): 1 mm. A line whose ends lie closer than this to another line is on it, and a piece shorter than
 * this is dropped: 0.05 mm on paper at 1:20, under any pen.
 */
export const TOL = 1e-3;
/** Along a line, any overlap longer than this counts: a curve's facets are shorter than `TOL`. */
export const EPS = 1e-7;
/** Metres: the grid lines are found by. A line is listed in every cell it passes, at half-cell steps. */
const CELL = 0.25;

export type Span = readonly [number, number];
/** `seen`: the last search (`nextQuery`) that met the line; `met`: the cell of that search's walk it was first met in. */
export interface Line { sx: number; sy: number; ex: number; ey: number; ux: number; uy: number; len: number; bin: number; seq: number; seen: number; met: number }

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
export type Grid = Map<number, Map<number, Cell>>;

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
  let lastX = NaN, lastY = NaN;
  for (let i = 0; i < steps; i++) {
    const t = (i * l.len) / (steps - 1);
    const cx = Math.floor((l.sx + l.ux * t) / CELL);
    const cy = Math.floor((l.sy + l.uy * t) / CELL);
    // Two steps a cell: the second finds the cell and those around it already taken.
    if (cx === lastX && cy === lastY) continue;
    lastX = cx; lastY = cy;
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
export function uncovered(lo: number, hi: number, covered: readonly Span[]): Span[] {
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

/** The line from (`sx`, `sy`) to (`ex`, `ey`); null when its ends are one place. */
export function lineAt(sx: number, sy: number, ex: number, ey: number): Line | null {
  const len = Math.hypot(ex - sx, ey - sy);
  if (len < EPS) return null;
  const ux = (ex - sx) / len, uy = (ey - sy) / len;
  return { sx, sy, ex, ey, ux, uy, len, bin: binOf(ux, uy, len), seq: -1, seen: -1, met: -1 };
}

export const lineOf = (a: Pt, b: Pt): Line | null => lineAt(a.x, a.y, b.x, b.y);

export function register(grid: Grid, g: Line): void {
  // Its place in registration order, once: a line registered in two grids (`shapesOffLines`) keeps one.
  if (g.seq < 0) g.seq = nextSeq++;
  const count = cellsOf(grid, g, false, true);
  for (let c = 0; c < count; c++) {
    const lists = cellList[c].lists;
    const listed = lists[g.bin];
    if (listed) listed.push(g); else lists[g.bin] = [g];
  }
}

/** Scratch for `coveredSpans`: the lines it met that lie on the line asked about. */
const hits: Line[] = [];

/**
 * The lines of `list` this search (`query`) meets for the first time, in cell `cell` of its walk; those on `g` go into `hits`
 * from `n`. How many hits then.
 */
function meet(list: Line[] | undefined, g: Line, query: number, cell: number, n: number): number {
  if (!list) return n;
  for (let i = 0; i < list.length; i++) {
    const k = list[i];
    if (k.seen === query) continue;
    k.seen = query;
    if (!onOneLine(g, k)) continue;
    k.met = cell;
    hits[n++] = k;
  }
  return n;
}

/**
 * What the lines in `grid` cover of `g`, measured along it from its start: a span per line on it, in the order the walk of
 * `g`'s cells first meets them, and within a cell in the order they were registered (`seq`). `uncovered` takes the spans away
 * one by one and drops a piece under `TOL` as it goes, so their order is part of the answer.
 *
 * A cell lists its lines by direction (`binOf`), each list in registration order, and a long line is listed in every cell it
 * passes. The lists a line can lie in were merged by `seq` for every cell, a scan of all their heads per line taken, though
 * nearly every line met is one already seen in the cell before or one that is not on `g`: on a large model's sheets that scan
 * was most of the merge. Now each list is read straight through, and only the lines on `g` (a few) are put in order.
 */
export function coveredSpans(grid: Grid, g: Line): Span[] {
  const query = nextQuery++;
  const count = cellsOf(grid, g, true, false);
  const before = (g.bin + BINS - 1) % BINS, after = (g.bin + 1) % BINS;
  let n = 0;
  for (let c = 0; c < count; c++) {
    const lists = cellList[c].lists;
    // The lists whose lines can lie on `g` (`binOf`): every one for a short line, else its own bin, the two beside it and the short lines.
    if (g.bin === BINS) for (let b = 0; b <= BINS; b++) n = meet(lists[b], g, query, c, n);
    else { n = meet(lists[before], g, query, c, n); n = meet(lists[g.bin], g, query, c, n); n = meet(lists[after], g, query, c, n); n = meet(lists[BINS], g, query, c, n); }
  }
  // By cell, then by registration: the hits come cell by cell already, so only those of one cell that came from different lists move.
  for (let i = 1; i < n; i++) {
    const k = hits[i];
    let j = i - 1;
    while (j >= 0 && (hits[j].met > k.met || (hits[j].met === k.met && hits[j].seq > k.seq))) { hits[j + 1] = hits[j]; j--; }
    hits[j + 1] = k;
  }
  const spans: Span[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = hits[i];
    const t0 = g.ux * (k.sx - g.sx) + g.uy * (k.sy - g.sy);
    const t1 = g.ux * (k.ex - g.sx) + g.uy * (k.ey - g.sy);
    spans[i] = [Math.min(t0, t1), Math.max(t0, t1)];
  }
  return spans;
}

/**
 * Metres: how near a line must come to the line a search is made along (`coveredSpans`) for the search to meet it. The search reads
 * the cells its walk passes and the cells around them, and a line is listed in the cells its walk passes (`register`), so a line it
 * meets comes within two cells of it; a third is room for the walks' rounding at a cell's edge.
 */
const REACH = 3 * CELL;
/** The most boxes a reach is mapped in (`reachOf`): searches spread over a kilometre are mapped in boxes of a metre or two, not a quarter. */
const REACH_BOXES = 1 << 20;

/**
 * Whether a line from `a` to `b` can be met by a search along one of `searched` (`coveredSpans`): yes for every line that comes
 * within `REACH` of one of them, so a line it answers no for is met by none and need not be listed in the grid at all. It may answer
 * yes for a line no search meets (it asks by the line's box, and a long diagonal's box is large). The searched lines' boxes, grown by
 * `REACH`, are marked in a map of boxes and counted; a line is asked about with a few sums, without being made a `Line`.
 */
export function reachOf(searched: readonly Line[]): (a: Pt, b: Pt) => boolean {
  if (!searched.length) return () => false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of searched) {
    x0 = Math.min(x0, g.sx, g.ex); y0 = Math.min(y0, g.sy, g.ey);
    x1 = Math.max(x1, g.sx, g.ex); y1 = Math.max(y1, g.sy, g.ey);
  }
  // A searched line off the map (not a finite number) leaves every line to be listed, as all were.
  if (!Number.isFinite(x0 + y0 + x1 + y1)) return () => true;
  x0 -= REACH; y0 -= REACH; x1 += REACH; y1 += REACH;
  const size = Math.max(CELL, Math.sqrt(((x1 - x0) * (y1 - y0)) / REACH_BOXES));
  const w = Math.floor((x1 - x0) / size) + 1, h = Math.floor((y1 - y0) / size) + 1;
  const col = (x: number) => Math.min(w - 1, Math.max(0, Math.floor((x - x0) / size)));
  const row = (y: number) => Math.min(h - 1, Math.max(0, Math.floor((y - y0) / size)));
  const marked = new Uint8Array(w * h);
  for (const g of searched) {
    const i1 = col(Math.max(g.sx, g.ex) + REACH), j0 = row(Math.min(g.sy, g.ey) - REACH), j1 = row(Math.max(g.sy, g.ey) + REACH);
    for (let i = col(Math.min(g.sx, g.ex) - REACH); i <= i1; i++) marked.fill(1, i * h + j0, i * h + j1 + 1);
  }
  // How many marked boxes lie below and left of each corner of the map's boxes: a span of boxes holds a mark when its corners' counts say so.
  const H = h + 1;
  const below = new Int32Array((w + 1) * H);
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < h; j++) below[(i + 1) * H + j + 1] = marked[i * h + j] + below[i * H + j + 1] + below[(i + 1) * H + j] - below[i * H + j];
  }
  return (a, b) => {
    const lx = Math.min(a.x, b.x), hx = Math.max(a.x, b.x), ly = Math.min(a.y, b.y), hy = Math.max(a.y, b.y);
    // Wholly off the map, or not a number (such a line is listed in no cell): no search meets it.
    if (!(hx >= x0 && lx <= x1 && hy >= y0 && ly <= y1)) return false;
    const i0 = col(lx), i1 = col(hx) + 1, j0 = row(ly), j1 = row(hy) + 1;
    return below[i1 * H + j1] - below[i0 * H + j1] - below[i1 * H + j0] + below[i0 * H + j0] > 0;
  };
}

export const whole = (left: readonly Span[], g: Line): boolean => left.length === 1 && left[0][0] === 0 && left[0][1] === g.len;
export const pointAt = (g: Line, t: number): Pt => ({ x: g.sx + g.ux * t, y: g.sy + g.uy * t });
