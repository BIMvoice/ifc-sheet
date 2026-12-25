/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Annotation geometry: where a dimension's lines, arrows and value go,
 * the geometric "skeleton" an annotation is picked, bounded and snapped by,
 * and the move / rotate / mirror of any entity shape (geometry delegates to
 * `transform.ts`; annotations map their points and keep text readable).
 */

import { nearestOnShape, shapeBounds } from './curves';
import { placeSymbol as placeLevelMark } from './level-mark';
import { mirrorShape, rotateShape, translateShape } from './transform';
import { findSymbol, missingSymbolMark, placeSymbol, axisLayout as engineAxisLayout, dimensionLayout as engineDimensionLayout, formatLength, formatLevel, levelLabel, textBoxOf, textLeaderOf, withWrapWidth, wrapHandleOf, wrapWidthAt, wrapWidthOf, type DimensionLayout, type LayoutOptions, type TextAlign } from '@bimvoice/ifcsheet';
import { add, mirrorPt, rotatePt } from './vec';
import { leaderTextRight } from './leader-segments';
import { textBlock, type TextFrame } from './text-block';
import { textWidthEm } from './text-width';
// A linear dimension's layout and the length format are the engine's (`dimension-layout.ts`), so the PDF of `ifcsheet build` prints the same figure (#479).
export { formatLength, type DimensionLayout, type LayoutOptions };
import { isGeometry, type AnnotationShape, type AxisShape, type DraftShape, type EntityShape, type Pt } from './types';

// The level figure, the radial and angular layouts and the axis bubbles are the engine's too (`dimension-layout.ts`).
export { formatLevel };

/**
 * A dimension's layout, with the leader of a figure moved off its line: the engine's one function (`dimension-figure.ts`), which the
 * PDF of `ifcsheet build` calls too. `frame` is the view the dimension is in (default: the view being annotated); the figure's width
 * is measured with the browser's font.
 */
export function dimensionLayout(shape: Extract<AnnotationShape, { type: 'dimension' | 'radial' | 'angular' }>, o: LayoutOptions = {}, frame: { up: 1 | -1; right: 1 | -1 } = { up: screenUp, right: screenRight }): DimensionLayout {
  return engineDimensionLayout(shape, o, frame, textWidthEm);
}

/**
 * Which way is "up on screen" in drawing y for the view being annotated
 * (+1 for sections / elevations, −1 for plans, whose drawing y points down
 * on screen). Text boxes grow upward on screen.
 */
let screenUp: 1 | -1 = 1;
export function setAnnotationScreenUp(sign: 1 | -1): void {
  screenUp = sign;
}

/**
 * Run `fn` with the screen-up direction of the view an entity lives in, then
 * put the session's back. Anything derived from an entity's text box (a
 * leader's tip, a section symbol's letter) is measured with this, so it comes
 * out the same whichever view the session happens to be looking at: on a page
 * that has just opened a project, none. `right` is the view's screen-right sign (-1: a side view, mirrored).
 */
export function withAnnotationScreenUp<T>(sign: 1 | -1, fn: () => T, right: 1 | -1 = 1): T {
  return withAnnotationFrame(sign, right, fn);
}

/** Which way drawing x runs on screen for the view being annotated (-1: mirrored, as in a side view). */
let screenRight: 1 | -1 = 1;
export function setAnnotationScreenRight(sign: 1 | -1): void {
  screenRight = sign;
}
export const annotationScreenRight = (): 1 | -1 => screenRight;

/** Run `fn` as drafting on a view whose screen-up and screen-right are these, then put the session's back (the batch annotating views that are not open, #333). */
export function withAnnotationFrame<T>(up: 1 | -1, right: 1 | -1, fn: () => T): T {
  const [wasUp, wasRight] = [screenUp, screenRight];
  [screenUp, screenRight] = [up, right];
  try {
    return fn();
  } finally {
    [screenUp, screenRight] = [wasUp, wasRight];
  }
}

export { HATCH_UNIT_M } from '@bimvoice/ifcsheet';

/**
 * The leader a text carries, drawing coordinates: from the edge of its frame to the tip on the element (the engine's `textLeaderOf`,
 * which the PDF of `ifcsheet build` places it with). `up` is the screen-up of the view the text is in (default: the view being annotated).
 */
export function textLeader(shape: Extract<AnnotationShape, { type: 'text' }>, up: 1 | -1 = screenUp, right: 1 | -1 = screenRight): { from: Pt; tip: Pt } | null {
  return textLeaderOf(shape, up, textWidthEm, right);
}

/** A text box's corners (frame included), as the text block lays it out about `p` (`anchor`: the point of the block it is, #977; `wrap`: the width it wraps in, text heights, #978; `right`: the view's screen-right sign, for a text shape on a side view). */
export function textBox(p: Pt, text: string, height: number, rotation: number, frame?: TextFrame, anchor?: TextAlign, wrap?: number, right: 1 | -1 = 1): Pt[] {
  return textBoxOf(p, text, height, rotation, frame, screenUp, textWidthEm, anchor, wrap, right);
}

type TextShape = Extract<AnnotationShape, { type: 'text' }>;

/** A text's width handle (#978), the width a drag of it to `q` gives, and the text wrapped in a width (none: unwrapped), its box's left edge kept. */
export const textWrapHandle = (shape: TextShape): Pt => wrapHandleOf(shape, screenUp, textWidthEm);
export const textWrapAt = (shape: TextShape, q: Pt): number => wrapWidthAt(shape, q, textWidthEm);
export const textWithWidth = (shape: TextShape, width: number | undefined): TextShape => withWrapWidth(shape, width, textWidthEm);

/**
 * A text box dragged from `a` to `b` (TEXT, #978): its width, and the text's insertion point in it, the start of the first line, one
 * text height under the box's top on the screen. Null for a box narrower than a text height, which is a click.
 */
export function textBoxFromCorners(a: Pt, b: Pt, height: number): { p: Pt; width: number } | null {
  const width = Math.abs(b.x - a.x);
  if (width < height) return null;
  const top = screenUp > 0 ? Math.max(a.y, b.y) : Math.min(a.y, b.y);
  return { p: { x: Math.min(a.x, b.x), y: top - screenUp * height }, width };
}

export const axisLayout: (shape: AxisShape) => { bubbles: Pt[]; r: number } = engineAxisLayout;

/** The next label in a series: 1 → 2, A → B, Z → AA, A1 → A2, B' → C'. */
export function nextAxisLabel(label: string): string {
  const num = /^(.*?)(\d+)(\D*)$/.exec(label);
  if (num) return `${num[1]}${String(Number(num[2]) + 1).padStart(num[2].length, '0')}${num[3]}`;
  const letters = /^(.*?)([A-Za-z]+)([^A-Za-z]*)$/.exec(label);
  if (!letters) return label;
  const chars = letters[2].split('');
  let i = chars.length - 1;
  for (; i >= 0; i--) {
    const c = chars[i];
    if (c === 'z' || c === 'Z') { chars[i] = c === 'z' ? 'a' : 'A'; continue; }
    chars[i] = String.fromCharCode(c.charCodeAt(0) + 1);
    break;
  }
  if (i < 0) chars.unshift(letters[2][0] === letters[2][0].toLowerCase() ? 'a' : 'A');
  return `${letters[1]}${chars.join('')}${letters[3]}`;
}

/** The lines an entity is picked, bounded and snapped by. */
export function entitySkeleton(shape: EntityShape): DraftShape[] {
  if (isGeometry(shape)) return [shape];
  switch (shape.type) {
    case 'text': {
      const box: DraftShape = { type: 'polyline', pts: textBox(shape.p, shape.text, shape.height, shape.rotation, shape.frame, shape.align, wrapWidthOf(shape), screenRight), closed: true };
      const line = textLeader(shape);
      return line ? [box, { type: 'polyline', pts: [line.from, line.tip], closed: false }] : [box];
    }
    case 'leader': {
      const end = shape.pts[shape.pts.length - 1];
      // The text sits beyond the end of the last segment, on whichever side of the screen that is.
      const toPlusX = (leaderTextRight(shape.pts, screenRight) ? screenRight : -screenRight) > 0;
      const width = textBlock(shape.text, shape.height).box.x1;
      const anchor = toPlusX ? end : { x: end.x - width, y: end.y };
      return [{ type: 'polyline', pts: shape.pts, closed: false }, { type: 'polyline', pts: textBox(anchor, shape.text, shape.height, 0), closed: true }];
    }
    case 'level': {
      const h = shape.height * screenUp;
      return [
        { type: 'polyline', pts: [shape.p, { x: shape.p.x - shape.height, y: shape.p.y + h }, { x: shape.p.x + shape.height, y: shape.p.y + h }], closed: true },
        { type: 'line', a: shape.p, b: { x: shape.p.x + shape.height * 5, y: shape.p.y } },
        // The words after the figure run past the line, so a sheet's frame that did not count them cut them off (`levelLabel`, in English, the longer).
        ...(shape.storeyName || shape.parapet !== undefined
          ? [{ type: 'polyline' as const, pts: textBox({ x: shape.p.x + shape.height * 1.3 * screenRight, y: shape.p.y + h * 1.15 }, levelLabel('en', shape), shape.height, 0), closed: true }]
          : []),
      ];
    }
    case 'symbol': {
      const def = findSymbol(shape.symbolId);
      if (!def) return missingSymbolMark(shape);
      const { geometry, texts } = placeSymbol(def, shape, screenUp);
      return [...geometry, ...texts.map((t): DraftShape => ({ type: 'polyline', pts: textBox(t.p, t.text, t.height, t.rotation, undefined, t.align), closed: true }))];
    }
    case 'hatch':
      return shape.loops.filter((l) => l.length >= 3).map((pts) => ({ type: 'polyline', pts, closed: true }));
    case 'axis': {
      const { bubbles, r } = axisLayout(shape);
      const rims: DraftShape[] = bubbles.map((c) => (shape.bubble === 'circle'
        ? { type: 'circle', c, r }
        : { type: 'polyline', pts: [{ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y - r }, { x: c.x + r, y: c.y + r }, { x: c.x - r, y: c.y + r }], closed: true }));
      return [{ type: 'line', a: shape.a, b: shape.b }, ...rims];
    }
    default:
      return dimensionLayout(shape).lines.map((l) => ({ type: 'line', a: l.a, b: l.b }));
  }
}

export function entityBounds(shape: EntityShape): { min: Pt; max: Pt } {
  const parts = entitySkeleton(shape).map(shapeBounds);
  if (parts.length === 0) return { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } };
  return {
    min: { x: Math.min(...parts.map((b) => b.min.x)), y: Math.min(...parts.map((b) => b.min.y)) },
    max: { x: Math.max(...parts.map((b) => b.max.x)), y: Math.max(...parts.map((b) => b.max.y)) },
  };
}

/** Distance from `p` to the entity; inside a hatch or a text box counts as on it. */
export function nearestOnEntity(shape: EntityShape, p: Pt): { point: Pt; dist: number } {
  if (insideArea(shape, p)) return { point: p, dist: 0 };
  return nearestOnEdges(shape, p);
}

/** Distance from `p` to the entity's lines only: a hatch's boundary or a text box's outline, never their interior. */
export function nearestOnEdges(shape: EntityShape, p: Pt): { point: Pt; dist: number } {
  let best = { point: p, dist: Infinity };
  for (const part of entitySkeleton(shape)) {
    const hit = nearestOnShape(part, p);
    if (hit.dist < best.dist) best = hit;
  }
  return best;
}

/** True when `p` lies inside a hatch or a text box: an area that counts as picked anywhere within it. */
export function insideArea(shape: EntityShape, p: Pt): boolean {
  return (shape.type === 'hatch' || shape.type === 'text') && insideAny(entitySkeleton(shape), p);
}

function insideAny(parts: DraftShape[], p: Pt): boolean {
  let inside = false;
  for (const part of parts) {
    if (part.type !== 'polyline') continue;
    const pts = part.pts;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      if ((pts[i].y > p.y) !== (pts[j].y > p.y) && p.x < ((pts[j].x - pts[i].x) * (p.y - pts[i].y)) / (pts[j].y - pts[i].y) + pts[i].x) inside = !inside;
    }
  }
  return inside;
}

function mapAnnotation(shape: AnnotationShape, f: (p: Pt) => Pt): AnnotationShape {
  switch (shape.type) {
    case 'text':
      return { ...shape, p: f(shape.p) };
    case 'leader':
      return { ...shape, pts: shape.pts.map(f) };
    case 'dimension':
      return { ...shape, a: f(shape.a), b: f(shape.b), at: f(shape.at), ...(shape.textAt ? { textAt: f(shape.textAt) } : {}) };
    case 'radial':
      return { ...shape, c: f(shape.c), at: f(shape.at) };
    case 'angular':
      return { ...shape, c: f(shape.c), a: f(shape.a), b: f(shape.b), at: f(shape.at) };
    // Symbol only: the reference keeps what it measured (a copy reads the same point, a mirror or
    // rotation never changes the number), and the symbol stays where it may be.
    case 'level':
      return placeLevelMark(shape, f(shape.p));
    case 'symbol':
      return { ...shape, p: f(shape.p) };
    case 'axis':
      return { ...shape, a: f(shape.a), b: f(shape.b) };
    case 'hatch':
      return { ...shape, loops: shape.loops.map((l) => l.map(f)) };
  }
}

export function translateEntity(shape: EntityShape, d: Pt): EntityShape {
  return isGeometry(shape) ? translateShape(shape, d) : mapAnnotation(shape, (p) => add(p, d));
}

export function rotateEntity(shape: EntityShape, center: Pt, angle: number): EntityShape {
  if (isGeometry(shape)) return rotateShape(shape, center, angle);
  const mapped = mapAnnotation(shape, (p) => rotatePt(p, center, angle));
  if (mapped.type === 'text') return { ...mapped, rotation: mapped.rotation + angle };
  if (mapped.type === 'symbol') return { ...mapped, rotation: mapped.rotation + angle * screenUp };
  if (mapped.type === 'hatch') return { ...mapped, angle: mapped.angle + (angle * 180) / Math.PI };
  return mapped;
}

/** Mirror: points reflect, text stays readable (not mirrored). */
export function mirrorEntity(shape: EntityShape, a: Pt, b: Pt): EntityShape {
  return isGeometry(shape) ? mirrorShape(shape, a, b) : mapAnnotation(shape, (p) => mirrorPt(p, a, b));
}

/** The current screen-up direction in drawing y (see {@link setAnnotationScreenUp}). */
export const annotationScreenUp = (): 1 | -1 => screenUp;
