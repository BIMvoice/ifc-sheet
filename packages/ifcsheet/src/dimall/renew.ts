/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL's dimensions on a view whose model has changed since they were placed. Each is a drawn length between two points: with a
 * wall moved it would go on printing the old figure, its ends in the air. A dimension with an end that is no longer on an edge of
 * what the view cuts is out of date: it is taken out, with the spans of its string that are gone with it, and the string is measured
 * again over that stretch, on the line it stood on. Everything else stays: a dimension that is still true, one drawn, moved to
 * other points or typed over by hand, and a span somebody deleted elsewhere. Pure: nothing is out of date on an unchanged model.
 */

import { dimensionLayout } from '../dimension-figure.js';
import type { AnnotationShape, DraftEntity, Pt } from '../draft-types.js';
import { isDimAll } from './apply.js';
import { cutOffAt } from './cut-short.js';
import { planDimAll, type DimAllInputs } from './dimall.js';
import { SAME_SPAN } from './done.js';
import { figureBoxIn, type DraftReader } from './measure.js';
import { pointInRing } from './outline.js';
import { readPlan } from './read.js';
import type { PlanPart } from './types.js';

type Dimension = DraftEntity & { shape: Extract<AnnotationShape, { type: 'dimension' }> };

export interface DimAllRenewal {
  /** The dimensions that are out of date, by draft id. */
  remove: string[];
  /** What the view is measured with in their place. */
  add: DraftEntity[];
}

/** How far across the string (metres) the edge an end measures to may lie from it: a cross wall ends at the core of a facade whose face the string measures from. */
const NEAR = 0.6;
/** A stamp holds centimetres: an end this close to it has not been moved by hand. */
const STAMPED = 0.015;

const dot = (p: Pt, q: Pt): number => p.x * q.x + p.y * q.y;
const same = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_SPAN;
const keyOf = (d: DraftEntity): string => String(d.params.dimAll).split('|')[0];
const isRoom = (key: string): boolean => key.startsWith('room:');
/** The strings of one kind on one side of the building; a room's chain is its own. */
const familyOf = (key: string): string => (isRoom(key) ? key : key.slice(0, key.indexOf('@')));
const faceOf = (key: string): number => Number(key.slice(key.indexOf('@') + 1));

/** Whether the dimension is as DIMALL placed it: between the points of its stamp, with its own figure and no anchor of a hand snap. Only these are measured again; any other is the person's. */
export function asDimAllPlaced(d: DraftEntity): d is Dimension {
  if (d.shape.type !== 'dimension' || d.shape.text || 'anchorA' in d.params || 'anchorB' in d.params) return false;
  const [key, from, to] = String(d.params.dimAll).split('|');
  if (from === undefined || to === undefined) return false;
  const { a, b } = d.shape;
  if (isRoom(key)) return Math.abs(Math.abs(Number(to) - Number(from)) / 100 - Math.hypot(b.x - a.x, b.y - a.y)) <= STAMPED;
  const at = (text: string, p: Pt) => { const [x, y] = text.split(',').map((v) => Number(v) / 100); return Math.abs(x - p.x) <= STAMPED && Math.abs(y - p.y) <= STAMPED; };
  return (at(from, a) && at(to, b)) || (at(from, b) && at(to, a));
}

interface Span { along: Pt; across: Pt; u0: number; u1: number; face: number; line: number }

/** Where a dimension measures, read along `along` (its own direction when none is given). */
function spanOf(d: Dimension, like?: Span): Span {
  const { a, b, at } = d.shape, len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const along = like?.along ?? { x: (b.x - a.x) / len, y: (b.y - a.y) / len }, across = { x: -along.y, y: along.x };
  const [p, q] = [dot(a, along), dot(b, along)];
  return { along, across, u0: Math.min(p, q), u1: Math.max(p, q), face: dot(a, across), line: dot(at, across) };
}

/** Whether `u` along the span is at an edge, or the middle, of a part near the string; of any part when `anywhere` (heights are measured beside the building). */
function onEdge(parts: readonly PlanPart[], s: Span, u: number, anywhere: boolean): boolean {
  return parts.some((part) => [...part.rings, ...(part.body ? [part.body] : [])].some((ring) => {
    const us = ring.map((p) => dot(p, s.along)), vs = ring.map((p) => dot(p, s.across));
    if (!anywhere && (Math.min(...vs) > s.face + NEAR || Math.max(...vs) < s.face - NEAR)) return false;
    return us.some((v) => same(v, u)) || same((Math.min(...us) + Math.max(...us)) / 2, u);
  }));
}

/** Whether a wall stands on a room's dimension: on its figure, or on the middle of its line. */
function underWall(parts: readonly PlanPart[], d: Dimension, { measure }: DraftReader): boolean {
  if (!isRoom(keyOf(d))) return false;
  const box = figureBoxIn(measure, dimensionLayout(d.shape, {}, measure.frame, measure.widthOf), d.shape.height);
  const centre = { x: (box[0].x + box[2].x) / 2, y: (box[0].y + box[2].y) / 2 };
  return parts.some((p) => p.kind === 'wall' && p.rings.some((ring) => [...box, centre, d.shape.at].some((q) => pointInRing(q, ring))));
}

const moved = (p: Pt, by: Pt): Pt => ({ x: p.x + by.x, y: p.y + by.y });

/** `d` in the look and on the layer of `old`, its line `by` away from where it was planned. */
function inPlaceOf(d: Dimension, old: Dimension, by: Pt): DraftEntity {
  const { dimAll: _stamp, measures: _measures, ...look } = old.params;
  const { dimAll, measures } = d.params;
  const shape = { ...d.shape, at: moved(d.shape.at, by), ...(d.shape.textAt ? { textAt: moved(d.shape.textAt, by) } : {}) };
  return { ...d, layerId: old.layerId, shape, params: { ...look, ...(dimAll !== undefined ? { dimAll } : {}), ...(measures !== undefined ? { measures } : {}) } };
}

/** What DIMALL's dimensions on the view have to become for the model as it is now; nothing when each still measures between two edges. */
export function renewDimAll(inputs: DimAllInputs): DimAllRenewal {
  const none: DimAllRenewal = { remove: [], add: [] };
  const old = inputs.placed.filter((d): d is Dimension => isDimAll(d) && asDimAllPlaced(d));
  // A view that cuts no wall gives nothing to measure against: its dimensions are left as they are.
  if (old.length === 0 || !inputs.parts.some((p) => p.kind === 'wall')) return none;
  const heights = !!(inputs.section || inputs.detail);
  const spans = new Map(old.map((d) => [d, spanOf(d)]));
  // Nor is the end of a cut that the wall goes on past (a gable under its roof) what an outer string measures to.
  const ends = heights ? [] : cutOffAt(inputs.parts, readPlan(inputs.parts).angle);
  const atCut = (d: Dimension, s: Span) => !isRoom(keyOf(d)) && ends.some((p) => Math.abs(dot(p, s.across) - s.face) <= NEAR && (same(dot(p, s.along), s.u0) || same(dot(p, s.along), s.u1)));
  const off = old.filter((d) => { const s = spans.get(d)!; return !onEdge(inputs.parts, s, s.u0, heights) || !onEdge(inputs.parts, s, s.u1, heights) || atCut(d, s); });
  // One that still reads right, in a room whose wall has come to stand on it, is placed again too.
  const covered = new Set(heights ? [] : old.filter((d) => underWall(inputs.parts, d, inputs.reader)));
  if (off.length === 0 && covered.size === 0) return none;

  const mine = new Set<DraftEntity>(old);
  const size = old[0].shape.height;
  const fresh = planDimAll({ ...inputs, settings: { ...inputs.settings, textHeight: size }, placed: inputs.placed.filter((d) => !mine.has(d)) }).add.filter((d): d is Dimension => d.shape.type === 'dimension');
  const freshAt = (key: string) => fresh.filter((d) => keyOf(d) === key);
  // An end the planner still measures to (the edge of a facade it reads off several parts) is not out of date.
  const planned = (d: Dimension): boolean => {
    const s = spans.get(d)!, key = keyOf(d);
    return fresh.some((f) => {
      const g = spanOf(f, s);
      return familyOf(keyOf(f)) === familyOf(key) && same(g.u0, s.u0) && same(g.u1, s.u1) && (heights || isRoom(key) || same(g.face, s.face));
    });
  };
  const placedAnew = (d: Dimension): boolean => covered.has(d) && fresh.some((f) => keyOf(f) === keyOf(d) && !underWall(inputs.parts, f, inputs.reader));
  const stale = old.filter((d) => placedAnew(d) || (off.includes(d) && !planned(d)));
  if (stale.length === 0) return none;

  // The heights of a section, and a detail's chains, stand on one side chosen for all of them: they are measured again together.
  if (heights) {
    if (fresh.length === 0) return { remove: stale.map((d) => d.id), add: [] };
    const names = new Set(old.map((d) => keyOf(d).split(':')[0]));
    return { remove: old.map((d) => d.id), add: fresh.filter((d) => names.has(keyOf(d).split(':')[0])).map((d) => inPlaceOf(d, old[0], { x: 0, y: 0 })) };
  }

  const remove = new Set<string>(), add: DraftEntity[] = [], used = new Set<string>();
  const oldKeys = new Set(old.map(keyOf));
  const keys = new Set(stale.map(keyOf));
  // A facade that is no longer there takes all its strings with it, the whole length that still reads right included: its line would stand in the building.
  const sideOf = (key: string) => key.slice(key.indexOf(':'));
  for (const key of [...keys]) if (!isRoom(key) && freshAt(key).length === 0) for (const k of oldKeys) if (sideOf(k) === sideOf(key) && freshAt(k).length === 0) keys.add(k);
  for (const key of keys) {
    const string = old.filter((d) => keyOf(d) === key), like = spans.get(string[0])!;
    // The string as it is planned now: the same one, or the nearest of its kind on that side when its facade has moved.
    const now = freshAt(key).length > 0 ? key : [...new Set(fresh.map(keyOf))]
      .filter((k) => !isRoom(k) && !isRoom(key) && familyOf(k) === familyOf(key) && !oldKeys.has(k) && !used.has(k))
      .sort((a, b) => Math.abs(faceOf(a) - faceOf(key)) - Math.abs(faceOf(b) - faceOf(key)))[0];
    const candidates = now === undefined ? [] : freshAt(now);
    if (now !== undefined) used.add(now);
    const still = (d: Dimension) => !placedAnew(d) && candidates.some((f) => { const g = spanOf(f, like), s = spanOf(d, like); return same(g.u0, s.u0) && same(g.u1, s.u1) && now === key; });
    const gone = string.filter((d) => !still(d));
    for (const d of gone) remove.add(d.id);
    // A span taken out at an end of the string leaves that end open: the building may have grown there.
    const all = string.map((d) => spanOf(d, like)), [end0, end1] = [Math.min(...all.map((s) => s.u0)), Math.max(...all.map((s) => s.u1))];
    const stretches = gone.map((d) => spanOf(d, like)).map((s) => ({ u0: same(s.u0, end0) ? -Infinity : s.u0, u1: same(s.u1, end1) ? Infinity : s.u1 }));
    for (const f of candidates) {
      const g = spanOf(f, like);
      if (string.some((d) => still(d) && same(spanOf(d, like).u0, g.u0) && same(spanOf(d, like).u1, g.u1))) continue;
      if (!stretches.some((s) => Math.min(s.u1, g.u1) - Math.max(s.u0, g.u0) > SAME_SPAN)) continue;
      const by = now === key && !isRoom(key) ? like.line - g.line : 0;
      add.push(inPlaceOf(f, gone[0], { x: like.across.x * by, y: like.across.y * by }));
    }
  }
  return { remove: [...remove], add };
}
