/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The checks of #967 for the tests: how many dimensions of a view measure a span another one already measures on the same
 * side, and how many lie on another's line over it; and the hand work the tests draw, made from what DIMALL drew (the same
 * points a user snaps to with the Dimension tool), without its stamp.
 */

import type { AnnotationShape, DraftEntity, Pt } from '../draft-types.js';
import { measuredDirection, SAME_SPAN } from './done.js';

type DimShape = Extract<AnnotationShape, { type: 'dimension' }>;
const dot = (p: Pt, q: Pt) => p.x * q.x + p.y * q.y;

interface Read { dir: Pt; n: Pt; d: DraftEntity; s: DimShape }

function readDims(drafts: readonly DraftEntity[]): Read[] {
  return drafts.flatMap((d) => {
    if (d.shape.type !== 'dimension') return [];
    const dir = measuredDirection(d.shape);
    return dir ? [{ dir, n: { x: -dir.y, y: dir.x }, d, s: d.shape }] : [];
  });
}

/** The room a stamped room dimension measures (`room:<GlobalId>:x|...`), else null. */
const roomOf = (d: DraftEntity): string | null => (String(d.params.dimAll ?? '').startsWith('room:') ? String(d.params.dimAll).split(':')[1] : null);
const parallel = (p: Read, q: Read) => Math.abs(p.dir.x * q.dir.y - p.dir.y * q.dir.x) <= 0.02;
const range = (s: DimShape, dir: Pt): [number, number] => [Math.min(dot(s.a, dir), dot(s.b, dir)), Math.max(dot(s.a, dir), dot(s.b, dir))];

/**
 * The dimensions that repeat an earlier one: the same span (ends within `SAME_SPAN` along it) measured on the same side, their
 * lines less than `band` apart (the outward band of a facade's strings, or a room; two rooms' own widths are not one span).
 * Each is named by its stamp or "hand".
 */
export function doubledSpans(drafts: readonly DraftEntity[], band: number): string[] {
  const dims = readDims(drafts);
  const out: string[] = [];
  dims.forEach((q, j) => {
    const [q0, q1] = range(q.s, q.dir);
    const twin = dims.slice(0, j).find((p) => {
      // Two rooms side by side measured between the same two x are two widths, not one twice.
      if (!parallel(p, q) || (roomOf(p.d) && roomOf(q.d) && roomOf(p.d) !== roomOf(q.d))) return false;
      const [p0, p1] = range(p.s, q.dir);
      return Math.abs(p0 - q0) <= SAME_SPAN && Math.abs(p1 - q1) <= SAME_SPAN && Math.abs(dot(p.s.at, q.n) - dot(q.s.at, q.n)) <= band;
    });
    if (twin) out.push(`${String(q.d.params.dimAll ?? 'hand')} = ${String(twin.d.params.dimAll ?? 'hand')}`);
  });
  return out;
}

/** The dimensions drawn over another one on its own line (lines within `near`), measuring a different span that overlaps it. */
export function onTop(drafts: readonly DraftEntity[], near: number): string[] {
  const dims = readDims(drafts);
  const out: string[] = [];
  dims.forEach((q, j) => {
    const [q0, q1] = range(q.s, q.dir);
    const under = dims.slice(0, j).find((p) => {
      if (!parallel(p, q) || Math.abs(dot(p.s.at, q.n) - dot(q.s.at, q.n)) > near) return false;
      const [p0, p1] = range(p.s, q.dir);
      const same = Math.abs(p0 - q0) <= SAME_SPAN && Math.abs(p1 - q1) <= SAME_SPAN;
      return !same && Math.min(p1, q1) - Math.max(p0, q0) > 5 * SAME_SPAN;
    });
    if (under) out.push(`${String(q.d.params.dimAll ?? 'hand')} on ${String(under.d.params.dimAll ?? 'hand')}`);
  });
  return out;
}

/** The string a stamp names (`inner:0,-1@3.00`, `room:...`): what comes before its points. */
export const stringOf = (d: DraftEntity): string => String(d.params.dimAll ?? '').split('|')[0];

/** `d` drawn by hand: no stamp, as `variant`, its line moved `shift` across its measured direction (towards the side its line stands on when positive) and its figure where the line puts it. */
export function byHand(d: DraftEntity, variant: 'aligned' | 'linear', shift: number, id: string): DraftEntity {
  const s = d.shape as DimShape;
  const dir = measuredDirection(s)!;
  const n = { x: -dir.y, y: dir.x };
  const side = Math.sign(dot({ x: s.at.x - s.a.x, y: s.at.y - s.a.y }, n)) || 1;
  const at = { x: s.at.x + n.x * side * shift, y: s.at.y + n.y * side * shift };
  const params = Object.fromEntries(Object.entries(d.params).filter(([k]) => k !== 'dimAll' && k !== 'measures'));
  return { ...d, id, params, shape: { type: 'dimension', variant, a: s.a, b: s.b, at, height: s.height } };
}

/** `d` moved `shift` further out across its line, figure and all: a string a user moved by hand. */
export function movedOut(d: DraftEntity, shift: number): DraftEntity {
  const s = d.shape as DimShape;
  const dir = measuredDirection(s)!;
  const n = { x: -dir.y, y: dir.x };
  const side = Math.sign(dot({ x: s.at.x - s.a.x, y: s.at.y - s.a.y }, n)) || 1;
  const by = (p: Pt): Pt => ({ x: p.x + n.x * side * shift, y: p.y + n.y * side * shift });
  return { ...d, shape: { ...s, at: by(s.at), ...(s.textAt ? { textAt: by(s.textAt) } : {}) } };
}
