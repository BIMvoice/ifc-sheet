/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a detail reads of the elements its cut passes through: each wall, slab or roof as stacks of layer outlines in the
 * element's own frame (`s` along the element, `t` across its thickness), and the same for the doors and windows. Pure, in
 * the view's drawing units (metres).
 */

import type { Pt } from '../draft-types.js';
import type { Box } from './outline.js';
import { boxOf } from './outline.js';
import type { PlanPart } from './types.js';

/** What a detail dimensions through: a plan cuts walls, a section walls, slabs and roofs. */
export type DetailKind = 'plan' | 'section' | 'elevation';

/** Layers of one element touch within this (metres). */
export const TOUCH = 0.01;
/** No element dimensioned through its thickness is thicker than this (metres): beyond it the outline is a mass, not a wall. */
const THICK_MAX = 1;

export interface Frame { u: Pt; n: Pt }

export const toFrame = (f: Frame, p: Pt): Pt => ({ x: p.x * f.u.x + p.y * f.u.y, y: p.x * f.n.x + p.y * f.n.y });
export const fromFrame = (f: Frame, s: number, t: number): Pt => ({ x: f.u.x * s + f.n.x * t, y: f.u.y * s + f.n.y * t });

/** A ring's extent in a frame: along (`s`) and across (`t`). */
export interface Extent { s0: number; s1: number; t0: number; t1: number }

export function extentOf(ring: readonly Pt[], f: Frame): Extent {
  const q = ring.map((p) => toFrame(f, p));
  return { s0: Math.min(...q.map((p) => p.x)), s1: Math.max(...q.map((p) => p.x)), t0: Math.min(...q.map((p) => p.y)), t1: Math.max(...q.map((p) => p.y)) };
}

/** The frame an element is read in: a wall of a section runs up, a slab of a section runs across, anything else runs along its longest outline edge. */
export function frameOfPart(part: PlanPart, kind: DetailKind): Frame {
  const unit = (u: Pt): Frame => {
    const flip = u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y < 0) ? -1 : 1;
    return { u: { x: u.x * flip, y: u.y * flip }, n: { x: -u.y * flip, y: u.x * flip } };
  };
  if (kind !== 'plan' && part.kind === 'wall') return unit({ x: 0, y: 1 });
  if (kind !== 'plan' && part.kind === 'slab') return unit({ x: 1, y: 0 });
  let best = { len: -1, u: { x: 1, y: 0 } };
  for (const ring of part.rings) {
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > best.len + 1e-9) best = { len, u: { x: (b.x - a.x) / len, y: (b.y - a.y) / len } };
    }
  }
  // An edge within a hair of an axis is on it.
  if (Math.abs(best.u.y) < 0.002) return unit({ x: 1, y: 0 });
  if (Math.abs(best.u.x) < 0.002) return unit({ x: 0, y: 1 });
  return unit(best.u);
}

/** The layers of one piece of an element, side by side across its thickness. */
export interface Stack extends Extent {
  part: PlanPart;
  f: Frame;
  /** The outlines of the layers. */
  rings: Pt[][];
  /** Where each layer starts and the last one ends, across (`t`): `layers.length + 1` values, ascending. */
  edges: number[];
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);

export const intersects = (a: Box, b: Box, shrink = 0): boolean => a.x0 + shrink < b.x1 && b.x0 + shrink < a.x1 && a.y0 + shrink < b.y1 && b.y0 + shrink < a.y1;

/** The pieces of `part` that its layers form, as the outlines meet. A piece whose layers do not follow one another across (a gap, or two overlapping) is not read. */
export function stacksOf(part: PlanPart, kind: DetailKind, crop: Box): Stack[] {
  const f = frameOfPart(part, kind);
  const rings = part.rings.filter((r) => r.length >= 3 && intersects(boxOf(r), crop));
  const ex = rings.map((r) => extentOf(r, f));
  const group = rings.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let i = 0; i < rings.length; i++) {
    for (let j = i + 1; j < rings.length; j++) {
      const [a, b] = [ex[i], ex[j]];
      const along = overlap(a.s0, a.s1, b.s0, b.s1);
      const touch = overlap(a.t0, a.t1, b.t0, b.t1) >= -TOUCH;
      if (touch && along > 0.5 * Math.min(a.s1 - a.s0, b.s1 - b.s0)) group[find(j)] = find(i);
    }
  }
  const out: Stack[] = [];
  for (const root of new Set(rings.map((_, i) => find(i)))) {
    const members = rings.map((_, i) => i).filter((i) => find(i) === root).sort((x, y) => ex[x].t0 - ex[y].t0 || ex[x].t1 - ex[y].t1);
    const edges: number[] = [];
    let ok = true, last = -Infinity;
    for (const i of members) {
      const e = ex[i];
      if (edges.length === 0) edges.push(e.t0, e.t1);
      else if (Math.abs(e.t0 - last) <= TOUCH) edges.push(e.t1);
      // A layer that lies on one already read (a second outline of it) adds nothing; any other overlap or gap is not a stack of layers.
      else if (!(Math.abs(e.t1 - last) <= TOUCH && edges.length >= 2 && Math.abs(e.t0 - edges[edges.length - 2]) <= TOUCH)) ok = false;
      last = edges[edges.length - 1];
    }
    const thick = edges[edges.length - 1] - edges[0];
    const s0 = Math.min(...members.map((i) => ex[i].s0)), s1 = Math.max(...members.map((i) => ex[i].s1));
    if (!ok || thick < TOUCH || thick > THICK_MAX || s1 - s0 < thick) continue;
    out.push({ part, f, rings: members.map((i) => rings[i]), edges, s0, s1, t0: edges[0], t1: edges[edges.length - 1] });
  }
  return out.sort((a, b) => a.s0 - b.s0 || a.t0 - b.t0);
}

/** The values ascending with those within `TOUCH / 5` of the one before merged into it. */
export function distinct(values: readonly number[]): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) if (out.length === 0 || v - out[out.length - 1] > TOUCH / 5) out.push(v);
  return out;
}
