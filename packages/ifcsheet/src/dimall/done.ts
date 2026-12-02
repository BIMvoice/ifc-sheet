/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the view already measures (#967): a dimension drawn by hand, or one DIMALL placed and the user then moved or edited,
 * counts for the span it measures, whatever stamp it carries. A span of a string is done when a dimension on the view measures
 * along the string's direction between the same two points (each end within `SAME_SPAN`, projected along the string) and its
 * line stands outside the building on that side. A room's clear width is done when a dimension measures between its two
 * faces with its line inside the room. What is done is never drawn again; hand work is never moved or deleted.
 */

import type { AnnotationShape, DraftEntity, Pt } from '../draft-types.js';
import { pointInRing } from './outline.js';
import type { PlannedString } from './types.js';

type DimShape = Extract<AnnotationShape, { type: 'dimension' }>;

/** Drawing units (metres) an end of a dimension may lie from the point a span measures to, along the string: a hand snap is exact, a model reloaded with a wall moved 10 cm is not the same span. */
export const SAME_SPAN = 0.01;
/** The sine of the angle a dimension may stand off the string's direction and still measure along it. */
const PARALLEL = 0.02;

const dot = (p: Pt, q: Pt) => p.x * q.x + p.y * q.y;

/** The direction a dimension measures in: an aligned one from its first point to its second, a linear one horizontal or vertical as its line was pulled (`linearLayout`). */
export function measuredDirection(s: DimShape): Pt | null {
  if (s.variant === 'linear') {
    const mid = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
    return Math.abs(s.at.y - mid.y) >= Math.abs(s.at.x - mid.x) ? { x: 1, y: 0 } : { x: 0, y: 1 };
  }
  const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  return len > 1e-9 ? { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len } : null;
}

/** The dimensions of the view that measure along `along`: their ends projected on it, in order, and where their line stands across it. */
export interface Measured {
  u0: number;
  u1: number;
  /** The line's place along `across` (the string's outward normal, or a room chain's normal). */
  line: number;
  shape: DimShape;
}

export function measuredAlong(drafts: readonly DraftEntity[], along: Pt, across: Pt): Measured[] {
  const out: Measured[] = [];
  for (const d of drafts) {
    if (d.shape.type !== 'dimension') continue;
    const dir = measuredDirection(d.shape);
    if (!dir || Math.abs(dir.x * along.y - dir.y * along.x) > PARALLEL) continue;
    const [p, q] = [dot(d.shape.a, along), dot(d.shape.b, along)];
    out.push({ u0: Math.min(p, q), u1: Math.max(p, q), line: dot(d.shape.at, across), shape: d.shape });
  }
  return out;
}

/** Whether one of `measured` measures from `a` to `b` along `along`, its line beyond `face` (the outer face's place along the outward normal). */
export function spanDone(measured: readonly Measured[], along: Pt, a: Pt, b: Pt, face: number): boolean {
  const [p, q] = [dot(a, along), dot(b, along)];
  const [u0, u1] = [Math.min(p, q), Math.max(p, q)];
  return measured.some((m) => Math.abs(m.u0 - u0) <= SAME_SPAN && Math.abs(m.u1 - u1) <= SAME_SPAN && m.line > face + SAME_SPAN);
}

/** Whether a dimension of `drafts` measures a room's clear width from `a` to `b` (its two faces), its line inside the room's `ring`. */
export function roomSpanDone(drafts: readonly DraftEntity[], a: Pt, b: Pt, ring: readonly Pt[]): boolean {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-9 || ring.length < 3) return false;
  const along = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }, across = { x: -along.y, y: along.x };
  const [p, q] = [dot(a, along), dot(b, along)];
  return measuredAlong(drafts, along, across).some((m) => {
    if (Math.abs(m.u0 - Math.min(p, q)) > SAME_SPAN || Math.abs(m.u1 - Math.max(p, q)) > SAME_SPAN) return false;
    // The middle of its dimension line: inside the room, not a dimension of the next room or of the facade outside.
    const s = (m.u0 + m.u1) / 2;
    return pointInRing({ x: along.x * s + across.x * m.line, y: along.y * s + across.y * m.line }, ring);
  });
}

/** Metres two dimensions must share along their lines to lie over one another; touching ends do not. */
const OVERLAP = 5 * SAME_SPAN;

interface Piece { s: PlannedString; line: number; lo: number; hi: number; measured: Measured[] }

/**
 * The strings of `strings` still to draw on a view that carries `drafts`: a span a dimension there already measures on that side
 * (`spanDone`), or that `stamped` says an earlier run placed, is left out; a string whose every span is done is left out whole,
 * one partly done keeps its missing spans, each run of them a string of its own. A string whose line would lie over a dimension
 * the view carries, along a stretch they share, stands one `step` out beyond it and beyond any other string there. A view
 * that carries no dimension gets `strings` themselves.
 */
export function stringsLeft(strings: readonly PlannedString[], drafts: readonly DraftEntity[], stamped: (s: PlannedString, a: Pt, b: Pt) => boolean, step: number): PlannedString[] {
  if (!drafts.some((d) => d.shape.type === 'dimension')) return [...strings];
  const pieces: Piece[] = [];
  for (const s of strings) {
    const face = dot(s.points[0], s.outward);
    const measured = measuredAlong(drafts, s.along, s.outward).filter((m) => m.line > face + SAME_SPAN);
    const done = s.points.slice(1).map((b, k) => stamped(s, s.points[k], b) || spanDone(measured, s.along, s.points[k], b, face));
    let k = 0;
    while (k < done.length) {
      if (done[k]) { k++; continue; }
      let end = k;
      while (end < done.length && !done[end]) end++;
      const whole = k === 0 && end === done.length;
      const part = whole ? s : { ...s, points: s.points.slice(k, end + 1), measures: s.measures.slice(k, end) };
      const [p, q] = [dot(part.points[0], s.along), dot(part.points[part.points.length - 1], s.along)];
      pieces.push({ s: part, line: face + s.offset, lo: Math.min(p, q), hi: Math.max(p, q), measured });
      k = end;
    }
  }
  // A line of the view, or of another string, that a piece would lie over: parallel, beyond the same face, sharing a stretch.
  const shares = (x: Piece, lo: number, hi: number) => Math.min(x.hi, hi) - Math.max(x.lo, lo) > OVERLAP;
  const near = (line: number, other: number) => Math.abs(line - other) < step * 0.99;
  const sameSide = (x: Piece, y: Piece) => Math.abs(dot(x.s.outward, y.s.outward) - 1) < 1e-6;
  const over = (x: Piece, line: number) => x.measured.find((m) => shares(x, m.u0, m.u1) && near(line, m.line))?.line;
  const moving = pieces.filter((x) => over(x, x.line) !== undefined).sort((x, y) => x.line - y.line);
  if (moving.length === 0) return pieces.map((x) => x.s);
  const placed = pieces.filter((x) => !moving.includes(x));
  for (const x of moving) {
    let line = x.line;
    for (let round = 0; round < 64; round++) {
      const hit = over(x, line) ?? placed.find((y) => sameSide(x, y) && shares(x, y.lo, y.hi) && near(line, y.line))?.line;
      if (hit === undefined) break;
      line = Math.max(line, hit + step);
    }
    x.s = { ...x.s, offset: line - dot(x.s.points[0], x.s.outward) };
    x.line = line;
    placed.push(x);
  }
  return pieces.map((x) => x.s);
}
