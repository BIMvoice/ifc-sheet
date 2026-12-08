/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A dimension's layout with the leader of a figure moved off its line (#479): the app's drafting and sheet and the engine's PDF all lay
 * a dimension out here. A figure moved above, below or past the end of its string (`textAt`) carries a short leader from the middle of
 * the dimension line to the figure's near edge; nothing for a figure left on its line. The leader is among the layout's lines: straight,
 * an arc (its chords, marked by the layout's `arc`) or none, as the style says (`LayoutOptions.leader`, #975, #1018).
 *
 * It depends on which way the view's screen runs (`frame`: `up` +1 for sections and elevations, -1 for plans; `right` -1 for a side
 * view), because the figure reads on the upper side of its line on the screen. The caller says which view it is.
 */

import { angularLayout, linearLayout, radialLayout, type DimensionLayout, type LayoutOptions } from './dimension-layout.js';
import { asTextAlign, type AnnotationShape, type Pt } from './draft-types.js';
import { formatDimension } from './draft-look.js';
import { fixedExtension, type DimStyle } from './draft-styles.js';
import type { SheetLocale } from './units-and-numbers.js';
import { figureUp, leaderOf } from './figure-layout.js';
import { leaderPieces, leaderSegments, type LeaderPieces } from './figure-leader.js';
import { textRun } from './text-align.js';
import { textBlock } from './text-block.js';
import { tableWidthEm, type TextFace } from './text-advance.js';

/** The way a view's screen runs: what `annotationFrameOf` (app) and the paper's signs (engine, `up` = -ky, `right` = kx) say of it. */
export interface ScreenFrame {
  up: 1 | -1;
  right: 1 | -1;
}

/**
 * The layout options a dimension style gives, in drawing units (`paperUnit` of them a paper millimetre): its extension lines, the
 * leader of a moved figure, the figure's number and where it stands along its line (#977). The app's screen and sheet and the engine's sheet take them from here.
 */
export function dimLayoutOptions(dim: DimStyle, paperUnit: number, locale: SheetLocale): LayoutOptions {
  const fixed = fixedExtension(dim);
  return {
    extGap: dim.extGap * paperUnit,
    extOver: dim.extOver * paperUnit,
    ...(fixed === undefined ? {} : { extLength: fixed * paperUnit }),
    ...(dim.figureLeader ? { leader: dim.figureLeader } : {}),
    format: (m: number) => formatDimension(locale, m, dim),
    locale,
    figureAlign: asTextAlign(dim.figureAlign),
    figureInset: dim.arrowSize * paperUnit,
  };
}

const half = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** The leader of a figure moved off its dimension line, in the layout's units: from the middle of the line to the figure's near edge. */
function figureLeader(layout: DimensionLayout, textAt: Pt, height: number, frame: ScreenFrame, widthOf: (line: string, face?: TextFace) => number, kind: LayoutOptions['leader']): LeaderPieces {
  const line = layout.lines[2];
  const along = { x: Math.cos(layout.textAngle), y: Math.sin(layout.textAngle) };
  const l = leaderOf(half(line.a, line.b), textAt, height, figureUp(along, frame.up, frame.right), along, textBlock(layout.label, height, undefined, undefined, widthOf).outer.x1);
  return l ? leaderPieces(kind, l.a, l.b, along) : { arc: [], line: null };
}

/** `layout` with its figure at the left or the right end of the dimension line, as it reads on the screen (#977), an inset in from the end; as it is when centred. */
function alignedFigure(layout: DimensionLayout, o: LayoutOptions, frame: ScreenFrame): DimensionLayout {
  const align = o.figureAlign;
  if (align !== 'left' && align !== 'right') return layout;
  const line = layout.lines[2];
  const run = textRun(layout.textAngle, frame);
  // The line goes from its first point along `textAngle`; read the other way, its last point is the left one.
  const along = run.x * (line.b.x - line.a.x) + run.y * (line.b.y - line.a.y) >= 0;
  const [left, right] = along ? [line.a, line.b] : [line.b, line.a];
  const inset = o.figureInset ?? 0;
  const textAt = align === 'left' ? { x: left.x + run.x * inset, y: left.y + run.y * inset } : { x: right.x - run.x * inset, y: right.y - run.y * inset };
  return { ...layout, textAt, textAlign: align };
}

/**
 * `layout` with its figure written upright, unrotated, centred on `textAt` (#1052). Beside its own span it needs no leader; past the end
 * of the line, in clear paper, one straight leader runs from the middle of the line to the figure's near edge.
 */
function uprightFigure(layout: DimensionLayout, textAt: Pt, height: number, frame: ScreenFrame, widthOf: (line: string, face?: TextFace) => number): DimensionLayout {
  const base = { ...layout, textAt, textAngle: 0 };
  const line = layout.lines[2], up = figureUp({ x: 1, y: 0 }, frame.up, frame.right);
  const block = textBlock(layout.label, height, undefined, undefined, widthOf).outer;
  const c = { x: textAt.x + up.x * height / 2, y: textAt.y + up.y * height / 2 };
  const run = { x: line.b.x - line.a.x, y: line.b.y - line.a.y }, len = Math.hypot(run.x, run.y) || 1;
  const t = ((c.x - line.a.x) * run.x + (c.y - line.a.y) * run.y) / len;
  if (t >= -1e-9 && t <= len + 1e-9) return base;
  const m = half(line.a, line.b), dx = c.x - m.x, dy = c.y - m.y;
  const k = Math.min((block.x1 - block.x0) / 2 / Math.max(Math.abs(dx), 1e-12), height / 2 / Math.max(Math.abs(dy), 1e-12));
  if (k >= 1) return base;
  return { ...base, lines: [...layout.lines, { a: m, b: { x: c.x - dx * k, y: c.y - dy * k } }] };
}

/** The layout of a linear, radial or angular dimension; a linear one's moved figure (`textAt`) is placed with its leader. `widthOf` measures the figure (default: the table). */
export function dimensionLayout(
  shape: Extract<AnnotationShape, { type: 'dimension' | 'radial' | 'angular' }>, o: LayoutOptions, frame: ScreenFrame, widthOf: (line: string, face?: TextFace) => number = tableWidthEm,
): DimensionLayout {
  if (shape.type === 'dimension') {
    const layout = linearLayout(shape.a, shape.b, shape.at, shape.variant, shape.text, o);
    if (!shape.textAt) return alignedFigure(layout, o, frame);
    // An upright figure (a span too short for it along its line) is written unrotated beside the line, centred on `textAt`, with no leader.
    if (shape.upright) return uprightFigure(layout, shape.textAt, shape.height, frame, widthOf);
    const leader = figureLeader(layout, shape.textAt, shape.height, frame, widthOf, o.leader);
    const from = layout.lines.length;
    return {
      ...layout, lines: [...layout.lines, ...leaderSegments(leader)], textAt: shape.textAt,
      ...(leader.arc.length > 1 ? { arc: { from, to: from + leader.arc.length - 1 } } : {}),
    };
  }
  if (shape.type === 'radial') return radialLayout(shape.c, shape.r, shape.at, shape.diameter, o);
  return angularLayout(shape.c, shape.a, shape.b, shape.at, o);
}

/** A layout's lines split for a writer: the straight ones, each a segment, and an arc leader as one run of points (null without one). */
export function layoutRuns(layout: DimensionLayout): { straight: { a: Pt; b: Pt }[]; arc: Pt[] | null } {
  const arc = layout.arc;
  if (!arc) return { straight: layout.lines, arc: null };
  return {
    straight: [...layout.lines.slice(0, arc.from), ...layout.lines.slice(arc.to)],
    arc: [layout.lines[arc.from].a, ...layout.lines.slice(arc.from, arc.to).map((l) => l.b)],
  };
}
