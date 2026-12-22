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
import { TOL, coveredSpans, lineOf, pointAt, reachOf, register, uncovered, whole, type Grid, type Line } from './line-overlap-grid.js';
import { LINE_DRAWN, LINE_RANK_SHIFT, LINE_RESTYLED, overlapPlan, type OverlapPlan, type PackedLines } from './line-overlap-plan.js';

const RANK: Record<string, number> = { cut: 0, projection: 1, hidden: 2 };

export interface StyledLine<L> {
  item: L;
  style: ItemStyle;
}

/**
 * What the merge reads of `lines` (`line-overlap-plan.ts`): each line's ends, whether the view draws it, whether it is restyled
 * on its own, the rank of its kind and its weight, in the order given. New arrays every time, so they can be handed to a worker.
 */
export function packedLines(lines: readonly StyledLine<StyleItem>[]): PackedLines {
  const ends = new Float64Array(lines.length * 4), weight = new Float64Array(lines.length), marks = new Uint8Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const { item, style } = lines[i];
    const e = item.line;
    // A line the view does not draw is passed on as it is and covers nothing.
    let drawn = 0;
    if (e && style.visible) { drawn = LINE_DRAWN; ends[i * 4] = e.start.x; ends[i * 4 + 1] = e.start.y; ends[i * 4 + 2] = e.end.x; ends[i * 4 + 3] = e.end.y; }
    weight[i] = style.weight;
    marks[i] = drawn | (style.restyled ? LINE_RESTYLED : 0) | ((RANK[style.kind] ?? 1) << LINE_RANK_SHIFT);
  }
  return { ends, weight, marks };
}

/** `lines` as `plan` leaves them: a line that gave something up becomes its pieces, in the order given. The plan must be these lines' own. */
export function withPlan<L extends StyleItem>(lines: readonly StyledLine<L>[], plan: OverlapPlan): StyledLine<L>[] {
  if (plan.count !== lines.length) throw new Error(`A merge plan made for ${plan.count} lines was given ${lines.length}`);
  if (!plan.changed.length) return [...lines];
  // Where each changed line's pieces start, and how many they are.
  const cut = new Map<number, readonly [number, number]>();
  for (let k = 0, at = 0; k < plan.changed.length; at += plan.kept[k], k++) cut.set(plan.changed[k], [at, plan.kept[k]]);
  const out: StyledLine<L>[] = [];
  for (let i = 0; i < lines.length; i++) {
    const pieces = cut.get(i);
    if (!pieces) { out.push(lines[i]); continue; }
    const { item, style } = lines[i];
    for (let p = pieces[0] * 4, end = p + pieces[1] * 4; p < end; p += 4) {
      out.push({ item: { ...item, line: { start: { x: plan.pieces[p], y: plan.pieces[p + 1] }, end: { x: plan.pieces[p + 2], y: plan.pieces[p + 3] } } }, style });
    }
  }
  return out;
}

/** `lines` with what lies on a line before them in rank taken away; a line the view does not draw is passed on as it is. */
export function withoutOverlaps<L extends StyleItem>(lines: readonly StyledLine<L>[]): StyledLine<L>[] {
  return withPlan(lines, overlapPlan(packedLines(lines)));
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
  // Only the lines a symbol's search can meet are listed (`reachOf`): an elevation's lines away from its doors and windows were each
  // made a line and listed in the grid, for nothing. Those listed are listed as before and in the same order, so the searches find
  // the same lines in the same order.
  const near = reachOf(symbols.flatMap((s) => [...s.heavy, ...s.thin].flatMap(segmentsOf)));
  for (const l of lines) {
    if (!near(l.start, l.end)) continue;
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
