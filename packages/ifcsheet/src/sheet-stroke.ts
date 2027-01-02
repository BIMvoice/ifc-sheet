/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the drafts of a viewport are drawn from on the paper (#479): the runs a pen draws, the text a label sets, and the helpers
 * the kinds of draft share (`sheet-annotations.ts`, `sheet-marks.ts`).
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import { arrowMark } from './dimension-layout.js';
import { readableDeg } from './draft-look.js';
import type { ModelTags } from './dxf-export-options.js';
import type { DxfTags } from './dxf-pen-tags.js';
import type { ArrowKind, TextStyle } from './draft-styles.js';
import type { CurvedShape } from './dxf-dimension-curved.js';
import type { SheetText } from './sheet-graphic.js';

/**
 * What a printed text or stroke belongs to, for the drawing check (#994): never printed. A drafted entity's strokes and texts carry
 * the view it is drafted on, its id and its shape type; the parts of a dimension say which is its line, its tick and its figure.
 */
export interface SheetRef {
  viewId: string;
  /** The drafted entity's id. */
  entity: string;
  /** Its shape type (`dimension`, `text`, `level`, ...). */
  kind: string;
  part?: 'line' | 'tick' | 'figure';
  /** Of a mark's sheet reference ("1 / A-301"): the view it names (`namedView`). The PDF makes the text a link to that view's sheet. */
  names?: string;
  /** A dimension figure moved off its line: the length of the leader that joins them, paper mm. */
  leaderMm?: number;
  /** With `leaderMm`: the paper mm from where the figure stands to its own place on its line. */
  home?: Point2D;
  /** A plain text draft (no leader): the paper mm one drawing metre along x and along y moves it by, so a move on the paper is a move of the draft (`drawing-fix.ts`). */
  paper?: { ex: Point2D; ey: Point2D };
}

/** Runs drawn with one pen on the paper: a drafted line's layer pen, a dimension's lines or its filled ticks. */
export interface SheetStroke extends ModelTags {
  colour: string;
  /** Paper mm. */
  width: number;
  /** Paper mm; absent: solid. */
  dash?: readonly number[];
  runs: readonly (readonly Point2D[])[];
  /** Filled instead of stroked (an arrow head); each run is closed. */
  fill?: boolean;
  /** With `fill`: the runs are the loops of one region, filled even-odd, so an island stays open. */
  region?: boolean;
  /** 0 to 1; absent: opaque. */
  opacity?: number;
  /** Ends and dots drawn round: a hatch dot is a run of no length. */
  round?: boolean;
  /** Each run is one circular arc stroked by its points (an arc leader, #1018): the DXF writes it as an ARC when it is whole. */
  arc?: boolean;
  /** The DXF tags of the drafting layer this was drawn on (`layerTags`, `lineTags`); the DXF writes it on that layer as the app's sheet does (#619). */
  dxf?: DxfTags;
  /** The DXF layer the app's sheet puts this on when it is no drafted thing: a schedule's rules (`SCHEDULE`); absent: the sheet's own. */
  layer?: 'SCHEDULE';
  /** The drafted entity this belongs to (`SheetRef`); absent for what the sheet draws of itself. */
  ref?: SheetRef;
  /** On a linear dimension's lines, drawn whole: the points it measures, for a DXF DIMENSION (`sheet-dimension.ts`). */
  dimension?: SheetDimension;
  /** On the lines of a radius, diameter or angular dimension drawn whole: what it measures, for a DXF DIMENSION (`sheet-dimension-curved.ts`). */
  curved?: SheetCurvedDimension;
}

/** A radius, diameter or angular dimension on the paper (mm): its points and how its style draws it. */
export interface SheetCurvedDimension {
  shape: CurvedShape<Point2D>;
  arrowSize: number;
  tick: boolean;
  above: boolean;
}

/** A linear dimension on the paper (mm): the points it measures, its dimension line's ends, and how its style draws it. */
export interface SheetDimension {
  a: Point2D;
  b: Point2D;
  from: Point2D;
  to: Point2D;
  aligned: boolean;
  arrowSize: number;
  tick: boolean;
  extGap: number;
  extOver: number;
  above: boolean;
}

/** The way a drawing's axes run on the paper (`paperSigns`): what a drawing angle reads as there. */
export interface Frame {
  kx: 1 | -1;
  ky: 1 | -1;
}

/** A drawing-space angle (radians) as the sheet's text angle: screen degrees, y down, folded to read (`readableDeg`). */
export const readableAngle = (angle: number, { kx, ky }: Frame): number => readableDeg((Math.atan2(Math.sin(angle) * ky, Math.cos(angle) * kx) * 180) / Math.PI);

/** How a drafted text is set: its style's weight and face, and its colour. */
export type TextInk = Pick<SheetText, 'bold' | 'face' | 'colour'>;

/** The ink of a text drawn in `style` and `colour`, as the app's `Label` draws it (`fontWeight`, `fontFamily`, `fontStyle`, `fill`). */
export function textInk(style: Pick<TextStyle, 'font' | 'bold' | 'italic'>, colour: string): TextInk {
  return { ...(style.bold ? { bold: true as const } : {}), ...(style.font !== 'sans' || style.italic ? { face: { font: style.font, italic: style.italic } } : {}), colour };
}

/** A text on the paper as the sheet's label draws it: at `p`, turned `deg` (screen, clockwise), its baseline moved `shift` across and `along` in its own frame, in `ink`. */
export function label(p: Point2D, text: string, size: number, deg: number, shift: number, align: SheetText['align'], ink: TextInk = {}, along = 0): SheetText {
  const r = (deg * Math.PI) / 180;
  return { at: { x: p.x - shift * Math.sin(r) + along * Math.cos(r), y: p.y + shift * Math.cos(r) + along * Math.sin(r) }, text, size, align, ...(deg ? { angle: -deg } : {}), ...ink };
}

/** A dot as a closed ring of points, for writers that fill paths. */
export function dotRing(c: Point2D, r: number): Point2D[] {
  const n = 12;
  return Array.from({ length: n + 1 }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) }));
}

/**
 * The strokes of the ticks of a dimension, a leader's head among them, at `tips` (paper points with the paper direction each
 * points along): open marks in `width`, filled ones as fills.
 */
export function tickStrokes(kind: ArrowKind, tips: readonly { p: Point2D; dir: Point2D }[], size: number, colour: string, width: number): SheetStroke[] {
  const marks = tips.map((t) => arrowMark(kind, t.p, t.dir, size));
  const open = marks.flatMap((m) => (m?.kind === 'run' && !m.fill ? [m.pts] : []));
  const filled = marks.flatMap((m) => (m?.kind === 'run' && m.fill ? [[...m.pts, m.pts[0]]] : m?.kind === 'dot' ? [dotRing(m.c, m.r)] : []));
  const out: SheetStroke[] = [];
  if (open.length) out.push({ colour, width, runs: open });
  if (filled.length) out.push({ colour, width: 0, runs: filled, fill: true });
  return out;
}
