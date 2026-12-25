/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Turning a dimension plan into ordinary dimensions on the view: each string
 * becomes a chain of aligned dimensions on one line, each stamped
 * (`params.dimAll`) with its place so a second run adds only what is missing,
 * and the "what is missing" check can tell the view has been dimensioned. A span
 * the view already measures, by hand or moved, is not drawn again (`done.ts`, #967).
 */

import { dimStyleOf, type StyleBook } from '../draft-look.js';
import { fixedExtension } from '../draft-styles.js';
import type { FigureOptions } from '../figure-layout.js';
import type { AnnotationShape, DraftEntity, Pt } from '../draft-types.js';
import { figureUp } from '../figure-layout.js';
import { makeDraft } from '../make-draft.js';
import { styledParamsIn } from '../style-fit.js';
import { avoidBoxes, frameOf, pieceRects, symbolPieces, type SymbolPiece } from './avoid.js';
import { layoutSides } from './sides.js';
import { uprightPlaces } from './upright.js';
import type { SheetLocale } from '../units-and-numbers.js';
import { printedFigureWidth, type DraftReader } from './measure.js';
import { stringsLeft } from './done.js';
import { STEP_MM } from './plan.js';
import type { Rect } from '../text-leader.js';
import type { DimensionPlan, PlannedString } from './types.js';

export interface DimensionTarget {
  viewId: string;
  layerId: string;
  textHeight: number;
  textStyle: string;
  dimStyle: string;
  /** The next id of a draft. */
  newId: () => string;
  /** The project's text and dimension styles, and the drawing units per paper millimetre where the view is drawn. */
  book: StyleBook;
  paperUnit: number;
  /** Which drafts are section symbols, and how a text is measured. */
  reader: DraftReader;
  /** The language and "Units and numbers" the figures are printed in; default English, the style's own unit. */
  locale?: SheetLocale;
  /** The GlobalId of a plan part (a door or window), to stamp on the dimension that measures it. */
  guidOf?: (partId: number) => string | null;
  /** Boxes of the tags and notes on the plan: a figure keeps clear of them like of a section symbol's letters. */
  clear?: readonly { x0: number; y0: number; x1: number; y1: number }[];
}

/** The stamp of one dimension of a string: the string's place and where it starts and ends, to the centimetre. */
export function stampOf(s: PlannedString, a: Pt, b: Pt): string {
  const cm = (p: Pt) => `${Math.round(p.x * 100)},${Math.round(p.y * 100)}`;
  return `${s.key}|${cm(a)}|${cm(b)}`;
}

export const isDimAll = (d: DraftEntity): boolean => typeof d.params.dimAll === 'string';

type DimShape = Extract<AnnotationShape, { type: 'dimension' }>;

type Fig = { lift: number; du: number };

/** The side of the building a string stands on: the outward normal of its facade, between the kind and the face in its key. */
const sideOf = (s: PlannedString) => s.key.slice(s.key.indexOf(':') + 1, s.key.indexOf('@'));

/**
 * The dimensions of every string, one per span, each with its figure placed (`drafting/figure-layout.ts`):
 * the strings of a side are laid out together, so a figure keeps clear of the lines and figures of all of them, those of a
 * recess and those of the front it opens in alike, and clear of those of another side they cross (`sides.ts`).
 */
function stringShapes(plan: DimensionPlan, height: number, avoid: readonly SymbolPiece[], widthOf: (metres: number, height: number) => number, style: Pick<FigureOptions, 'leader' | 'extLength'> = {}): Map<PlannedString, DimShape[]> {
  const out = new Map<PlannedString, DimShape[]>();
  const groups = new Map<string, PlannedString[]>();
  for (const s of plan.strings) groups.set(sideOf(s), [...(groups.get(sideOf(s)) ?? []), s]);
  const sides = [...groups.values()].map((group) => {
    const lineOf = (s: PlannedString) => frameOf(s).face + s.offset;
    group.sort((x, y) => lineOf(x) - lineOf(y));
    const frame = frameOf(group[0]);
    // Each string's own face in that frame: zero on a side with one facade.
    const faceOf = (s: PlannedString) => frameOf(s).face - frame.face;
    // A plan draws with screen = drawing axes; extension lines run 1.5 mm past the line, 0.6 of a 2.5 mm text.
    const up = figureUp(group[0].along, plan.frame?.up ?? -1, plan.frame?.right ?? 1);
    const spans = group.map((s) => s.points.slice(1).map((b, i): DimShape => {
      const a = s.points[i];
      const mid = { x: (a.x + b.x) / 2 + s.outward.x * s.offset, y: (a.y + b.y) / 2 + s.outward.y * s.offset };
      return { type: 'dimension', variant: 'aligned', a, b, at: mid, height };
    }));
    const u = (p: Pt) => p.x * frame.along.x + p.y * frame.along.y;
    // The figures a short span cannot carry along its line are written upright beside it, and take no room on the line.
    const taken: Rect[] = [], blocks = group.some((s) => s.upright) ? pieceRects(avoid, height * 0.25) : [];
    const upright = group.map((s, i) => uprightPlaces(s, spans[i], height, figureUp({ x: 1, y: 0 }, plan.frame?.up ?? -1, plan.frame?.right ?? 1), widthOf, blocks, taken));
    const strings = group.map((s, i) => ({ points: s.points.map(u), face: faceOf(s), offset: faceOf(s) + s.offset, widths: spans[i].map((d, k) => (upright[i][k] ? 0 : widthOf(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y), height))) }));
    const options: FigureOptions = { height, sigma: up.x * frame.outward.x + up.y * frame.outward.y > 0 ? 1 : -1, over: height * 0.6, obstacles: avoidBoxes(avoid, frame, height), ...style };
    return { group, spans, upright, up, frame, strings, options };
  });
  layoutSides(sides).forEach((places, n) => {
    const { group, spans, upright, up, frame } = sides[n];
    group.forEach((s, i) => out.set(s, spans[i].map((d, k): DimShape => {
      const at = upright[i][k];
      if (at) return { ...d, textAt: at, upright: true };
      const p: Fig = places[i][k];
      if (p.lift === 0 && p.du === 0) return d;
      return { ...d, textAt: { x: d.at.x + frame.along.x * p.du + up.x * p.lift * height, y: d.at.y + frame.along.y * p.du + up.y * p.lift * height } };
    })));
  });
  return out;
}

/** The dimensions of `plan` that the view does not carry yet. */
export function dimensionDrafts(plan: DimensionPlan, target: DimensionTarget, existing: readonly DraftEntity[], viewDrafts: readonly DraftEntity[] = []): DraftEntity[] {
  const done = new Set(existing.flatMap((d) => (typeof d.params.dimAll === 'string' ? [d.params.dimAll] : [])));
  const out: DraftEntity[] = [];
  const boxPieces = (target.clear ?? []).map((r): SymbolPiece => ({ kind: 'head', a: { x: r.x0, y: r.y0 }, b: { x: r.x1, y: r.y1 }, box: [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }] }));
  // The figures are placed against the leader and the extension lines the style draws (#975, #976, #1018).
  const dim = dimStyleOf(target.book, target.dimStyle), fixed = fixedExtension(dim);
  const style = { ...(dim.figureLeader ? { leader: dim.figureLeader } : {}), ...(fixed === undefined ? {} : { extLength: fixed * target.paperUnit }) };
  // What the view measures already, by hand or by an earlier run, is not drawn again (#967); what is left stands clear of it.
  const strings = stringsLeft(plan.strings, viewDrafts, (s, a, b) => done.has(stampOf(s, a, b)), STEP_MM * target.paperUnit);
  const shapes = stringShapes({ ...plan, strings }, target.textHeight, [...symbolPieces(viewDrafts, target.reader), ...boxPieces], printedFigureWidth(target.reader.measure, target.book, target.dimStyle, target.locale ?? 'en'), style);
  for (const s of strings) {
    (shapes.get(s) ?? []).forEach((shape, k) => {
      const stamp = stampOf(s, shape.a, shape.b);
      const part = s.measures[k];
      const measures = part !== null && part !== undefined ? target.guidOf?.(part) : null;
      if (done.has(stamp)) return;
      done.add(stamp);
      const styled = styledParamsIn(target.book, target.paperUnit, shape, { textStyle: target.textStyle, dimStyle: target.dimStyle });
      out.push(makeDraft(shape, { id: target.newId(), viewId: target.viewId, layerId: target.layerId, params: { ...styled, dimAll: stamp, ...(measures ? { measures } : {}) } }));
    });
  }
  return out;
}
