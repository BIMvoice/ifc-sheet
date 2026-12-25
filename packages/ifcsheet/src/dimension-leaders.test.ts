/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #975, #1018: the leader of a dimension's moved figure is straight (the default, as before), an arc that leaves the dimension line
 * square to it, or none; set in the dimension style and per dimension. #976: extension lines start at a gap from the object, or run a
 * set length back from the dimension line. The sheet the PDF and DXF are written from draws what the style says, the DXF stores an arc
 * leader as one ARC, and the figure placement judges crossings on the leader that is drawn.
 */

import { describe, expect, it } from 'vitest';
import type { Point2D } from '@ifc-lite/drawing-2d';
import { clipSegment } from './clip.js';
import type { SheetViewport } from './document.js';
import { dimensionLayout, layoutRuns } from './dimension-figure.js';
import { linearLayout } from './dimension-layout.js';
import { DEFAULT_DIM_STYLE, type DimStyle, type FigureLeader } from './draft-styles.js';
import type { AnnotationShape, DraftEntity, Pt } from './draft-types.js';
import { leaderPieces, leaderSegments, arcThrough } from './figure-leader.js';
import { layoutFacade, type FacadeString, type FigurePlace } from './figure-layout.js';
import { viewportAnnotations, type SheetAnnotations } from './sheet-annotations.js';
import { readDimStyles } from './standards-read.js';
import { dxfText } from './__fixtures__/dxf-text.js';
import type { SheetGraphic } from './sheet-graphic.js';

const close = (a: Pt, b: Pt, eps = 1e-9) => Math.hypot(a.x - b.x, a.y - b.y) < eps;

describe('the pieces of a moved figure\'s leader', () => {
  const from = { x: 0, y: 0 }, along = { x: 1, y: 0 };

  it('straight is the one segment, none is nothing', () => {
    expect(leaderPieces('straight', from, { x: 2, y: 3 }, along)).toEqual({ arc: [], line: { a: from, b: { x: 2, y: 3 } } });
    expect(leaderPieces(undefined, from, { x: 2, y: 3 }, along)).toEqual({ arc: [], line: { a: from, b: { x: 2, y: 3 } } });
    expect(leaderPieces('none', from, { x: 2, y: 3 }, along)).toEqual({ arc: [], line: null });
  });

  it('an arc leaves the line square to it and ends on the figure, on one circle', () => {
    const to = { x: 1, y: 3 };
    const { arc, line } = leaderPieces('arc', from, to, along);
    expect(line).toBeNull();
    expect(close(arc[0], from)).toBe(true);
    expect(close(arc[arc.length - 1], to)).toBe(true);
    // Square to the dimension line where it starts: the first chord runs nearly along the normal.
    const first = { x: arc[1].x - arc[0].x, y: arc[1].y - arc[0].y };
    expect(Math.abs(first.x) / Math.hypot(first.x, first.y)).toBeLessThan(0.05);
    // Every point on the circle the DXF stores.
    const c = arcThrough(arc)!;
    for (const p of arc) expect(Math.hypot(p.x - c.c.x, p.y - c.c.y)).toBeCloseTo(c.r, 9);
    // Centre on the dimension line, radius (p² + q²) / 2q.
    expect(c.c.y).toBeCloseTo(0, 9);
    expect(c.r).toBeCloseTo((9 + 1) / 2, 9);
  });

  it('a figure further along than across: a quarter turn of the distance across, then straight on to the figure', () => {
    const to = { x: -3, y: -1 };
    const { arc, line } = leaderPieces('arc', from, to, along);
    expect(close(arc[arc.length - 1], { x: -1, y: -1 })).toBe(true);
    expect(line).not.toBeNull();
    expect(close(line!.a, { x: -1, y: -1 }) && close(line!.b, to)).toBe(true);
    expect(arcThrough(arc)!.r).toBeCloseTo(1, 9);
  });

  it('a figure straight across, or on the line itself, gets the segment', () => {
    expect(leaderPieces('arc', from, { x: 0, y: 2 }, along)).toEqual({ arc: [], line: { a: from, b: { x: 0, y: 2 } } });
    expect(leaderPieces('arc', from, { x: 2, y: 0 }, along)).toEqual({ arc: [], line: { a: from, b: { x: 2, y: 0 } } });
  });
});

describe('extension lines from the object or of a set length (#976)', () => {
  const a = { x: 0, y: 0 }, b = { x: 4, y: 0 }, at = { x: 2, y: 1 };

  it('from the object: they start the gap off it, as before', () => {
    const l = linearLayout(a, b, at, 'aligned', undefined, { extGap: 0.1, extOver: 0.15 });
    expect(l.lines[0]).toEqual({ a: { x: 0, y: 0.1 }, b: { x: 0, y: 1.15 } });
  });

  it('a set length: as far below the dimension line as asked, the overshoot above, whatever the distance to the object', () => {
    for (const y of [1, 3]) {
      const l = linearLayout(a, b, { x: 2, y }, 'aligned', undefined, { extGap: 0.1, extOver: 0.15, extLength: 0.15 });
      expect(l.lines[0].a.y).toBeCloseTo(y - 0.15, 12);
      expect(l.lines[0].b.y).toBeCloseTo(y + 0.15, 12);
      expect(l.lines[1].a.y).toBeCloseTo(y - 0.15, 12);
    }
  });

  it('never runs past the object', () => {
    const l = linearLayout(a, b, { x: 2, y: 0.05 }, 'aligned', undefined, { extLength: 0.15 });
    expect(l.lines[0].a).toEqual({ x: 0, y: 0 });
  });
});

// A plan at 1:100 (a drawing metre is 10 paper mm), the drawing's origin at paper (100, 100), y up the paper.
const vp = { id: 'vp', viewId: 'v', x: 100, y: 100, scale: 100 } as unknown as SheetViewport;
const at = (p: Pt): Point2D => ({ x: 100 + p.x * 10, y: 100 - p.y * 10 });
const MOVED: AnnotationShape = { type: 'dimension', variant: 'aligned', a: { x: 0, y: 0 }, b: { x: 0.4, y: 0 }, at: { x: 0.2, y: 1 }, height: 0.25, textAt: { x: 0.6, y: 2.2 } };
const print = (dim: Partial<DimStyle>, params: DraftEntity['params'] = {}) => viewportAnnotations(
  { view: undefined, vp, at, frame: { kx: 1, ky: -1 }, box: null },
  { drafts: [{ id: 'd', viewId: 'v', layerId: 'L', shape: MOVED, params } as DraftEntity], layers: [], groups: [], book: { textStyles: [], dimStyles: [{ ...DEFAULT_DIM_STYLE, ...dim }] }, locale: 'en' } satisfies SheetAnnotations,
);

describe('the sheet draws the leader the style asks for', () => {
  it('a style saved before the setting draws what an explicit straight leader draws, stroke for stroke', () => {
    expect(print({})).toEqual(print({ figureLeader: 'straight' }));
    expect(print({}).strokes.some((s) => s.arc)).toBe(false);
  });

  it('an arc: one run marked as an arc, ending where the straight leader ends', () => {
    const straight = print({}).strokes[0].runs;
    const arcs = print({ figureLeader: 'arc' }).strokes.filter((s) => s.arc);
    expect(arcs).toHaveLength(1);
    expect(arcs[0].runs).toHaveLength(1);
    const run = arcs[0].runs[0];
    const leader = straight[straight.length - 1];
    expect(close(run[0], leader[0], 1e-6) && close(run[run.length - 1], leader[1], 1e-6)).toBe(true);
    // The rest of the dimension is the straight leader's sheet without that leader.
    expect(print({ figureLeader: 'arc' }).strokes[0].runs).toEqual(straight.slice(0, -1));
  });

  it('none: no leader, the figure where it was moved', () => {
    const none = print({ figureLeader: 'none' });
    expect(none.strokes[0].runs).toEqual(print({}).strokes[0].runs.slice(0, -1));
    expect(none.texts.map((t) => t.at)).toEqual(print({}).texts.map((t) => t.at));
  });

  it('a dimension\'s own setting overrides its style\'s', () => {
    expect(print({ figureLeader: 'arc' }, { 'o.figureLeader': 'none' })).toEqual(print({ figureLeader: 'none' }));
    expect(print({}, { 'o.figureLeader': 'arc' })).toEqual(print({ figureLeader: 'arc' }));
  });

  it('fixed extension lines run the set paper length from the line', () => {
    const fixed = print({ extMode: 'fixed', extLength: 2 }).strokes[0].runs;
    // The first extension line: from 2 mm short of the dimension line (paper y 90) to the overshoot past it.
    expect(fixed[0][0].y).toBeCloseTo(92, 9);
    expect(fixed[0][1].y).toBeCloseTo(90 - DEFAULT_DIM_STYLE.extOver, 9);
    // Without a length, as long below the line as above.
    expect(print({ extMode: 'fixed' }).strokes[0].runs[0][0].y).toBeCloseTo(90 + DEFAULT_DIM_STYLE.extOver, 9);
  });

  it('a project file keeps the settings, and a style without them reads as it was', () => {
    const [, read] = readDimStyles({ dimStyles: [{ ...DEFAULT_DIM_STYLE }, { ...DEFAULT_DIM_STYLE, id: 'x', figureLeader: 'arc', extMode: 'fixed', extLength: 2 }] });
    expect(read).toMatchObject({ figureLeader: 'arc', extMode: 'fixed', extLength: 2 });
    expect(readDimStyles({ dimStyles: [{ ...DEFAULT_DIM_STYLE }] })[0]).toEqual(DEFAULT_DIM_STYLE);
    expect(readDimStyles({ dimStyles: [{ ...DEFAULT_DIM_STYLE, figureLeader: 'wavy', extMode: 'long', extLength: -1 }] })[0]).toEqual(DEFAULT_DIM_STYLE);
  });
});

describe('the DXF stores an arc leader as one ARC', () => {
  const sheetOf = (dim: Partial<DimStyle>): SheetGraphic => ({
    sheetId: 's', number: 'A-101', name: 'Plan', paper: { w: 420, h: 297 }, frame: [], fills: [], cut: [], lines: [], pens: [],
    symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [], viewports: [], strokes: print(dim).strokes,
  });
  const entities = (dxf: string) => {
    const lines = dxf.split(/\r?\n/).map((l) => l.trim());
    const start = lines.findIndex((l, i) => l === 'ENTITIES' && lines[i - 1] === '2');
    const out: Record<string, string>[] = [];
    for (let i = start + 1; i + 1 < lines.length; i += 2) {
      if (lines[i] !== '0') continue;
      if (lines[i + 1] === 'ENDSEC') break;
      const e: Record<string, string> = { kind: lines[i + 1] };
      for (let j = i + 2; j + 1 < lines.length && lines[j] !== '0'; j += 2) e[lines[j]] ??= lines[j + 1];
      out.push(e);
    }
    return out;
  };

  it('an arc leader is an ARC on the circle the sheet strokes, sweeping from the dimension line to the figure', () => {
    const run = print({ figureLeader: 'arc' }).strokes.find((s) => s.arc)!.runs[0];
    const arcs = entities(dxfText(sheetOf({ figureLeader: 'arc' }))).filter((e) => e.kind === 'ARC');
    expect(arcs).toHaveLength(1);
    const [cx, cy, r, s, e] = ['10', '20', '40', '50', '51'].map((k) => Number(arcs[0][k]));
    // The DXF is y up from the paper's bottom.
    const flip = (p: Point2D) => ({ x: p.x, y: 297 - p.y });
    for (const p of run.map(flip)) expect(Math.hypot(p.x - cx, p.y - cy)).toBeCloseTo(r, 3);
    const ends = [run[0], run[run.length - 1]].map(flip).map((p) => ((Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 360) % 360);
    const [lo, hi] = [s, e].sort((x, y) => x - y), [want0, want1] = ends.sort((x, y) => x - y);
    expect(lo).toBeCloseTo(want0, 3);
    expect(hi).toBeCloseTo(want1, 3);
  });

  it('a straight leader and a style saved before the setting write no ARC', () => {
    expect(entities(dxfText(sheetOf({}))).some((e) => e.kind === 'ARC')).toBe(false);
    expect(dxfText(sheetOf({}))).toBe(dxfText(sheetOf({ figureLeader: 'straight' })));
  });
});

describe('the layout carries the arc it draws', () => {
  it('the arc\'s chords are among the lines, after the extension and dimension lines, and the runs give it back whole', () => {
    const layout = dimensionLayout(MOVED as Extract<AnnotationShape, { type: 'dimension' }>, { leader: 'arc' }, { up: 1, right: 1 });
    expect(layout.arc?.from).toBe(3);
    const runs = layoutRuns(layout);
    expect(runs.straight).toEqual([...layout.lines.slice(0, 3), ...layout.lines.slice(layout.arc!.to)]);
    expect(runs.arc).toHaveLength(layout.arc!.to - layout.arc!.from + 1);
  });
});

/**
 * The figure placement with arc leaders (#999's crossing rule, on the leader that is drawn). A string at 1:100, 2.5 mm figures: the glyphs
 * of a figure and its leader are measured as `figure-layout.ts` measures them (the gap under the glyphs 0.3, their height 0.72, in text heights).
 */
describe('figures placed against the arc leaders they carry (#1018)', () => {
  const H = 0.25, GAP = 0.3, ASCENT = 0.72;
  // Another string until a figure stood off the column of its neighbours: on the old one the arc and the straight leaders then went to places free for both.
  const s: FacadeString = { points: [0, 0.242, 0.369, 1.045, 1.66, 1.968, 2.391, 3.603], offset: 1, widths: [0.597, 0.602, 0.572, 0.475, 0.422, 0.47, 0.435] };
  const o = { height: H, sigma: 1 as const, over: 0.15 };
  const glyphs = (i: number, p: FigurePlace) => {
    const u = (s.points[i] + s.points[i + 1]) / 2 + p.du, v = s.offset + p.lift * H + GAP * H;
    return { x: u - s.widths[i] / 2, y: v, w: s.widths[i], h: ASCENT * H };
  };
  const leader = (i: number, p: FigurePlace, kind: FigureLeader) => {
    const u = (s.points[i] + s.points[i + 1]) / 2, half = s.widths[i] / 2;
    const end = p.lift * H + (p.lift < 0 ? (GAP + ASCENT) * H : 0);
    return leaderSegments(leaderPieces(kind, { x: u, y: s.offset }, { x: u + p.du + Math.max(-half, Math.min(half, -p.du)), y: s.offset + end }, { x: 1, y: 0 }));
  };
  /** The pairs (leader of i, figure of j) where a leader of `kind` runs through another figure. */
  const crossings = (places: FigurePlace[], kind: FigureLeader) => places.flatMap((p, i) => (p.lift === 0 && p.du === 0 ? [] : places.flatMap((q, j) => (j !== i && leader(i, p, kind).some((g) => clipSegment(g.a, g.b, glyphs(j, q)) !== null) ? [[i, j]] : []))));

  it('no arc leader runs through a figure, and a figure takes a place only an arc leader leaves free', () => {
    const [arc] = layoutFacade([s], { ...o, leader: 'arc' });
    const [straight] = layoutFacade([s], o);
    expect(arc.every((p) => p.clear) && straight.every((p) => p.clear)).toBe(true);
    expect(crossings(arc, 'arc')).toEqual([]);
    expect(crossings(straight, 'straight')).toEqual([]);
    // A straight leader to the place the arc's figure took would run through a figure: the placement judged the arc.
    expect(crossings(arc, 'straight').length).toBeGreaterThan(0);
  });

  it('with no leaders, nothing can cross, and every figure still finds a free place', () => {
    const [none] = layoutFacade([s], { ...o, leader: 'none' });
    expect(none.every((p) => p.clear)).toBe(true);
  });
});
