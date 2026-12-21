/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The direction a door's symbol runs along. Its footprint's minimum-area rectangle is not always the door's: a sliding door's
 * panels stand staggered across the wall, one at each face, so its footprint is a slanted band, and a rectangle turned against
 * the wall encloses it in less area. FZK-Haus's terrace door was drawn turned 1.11 degrees, the 841 house's sliding doors 0.17.
 * The symbol runs along the wall the door stands in; failing that (no host, or a wall that is not a straight band), along the
 * door's own placement X; failing both, its footprint's rectangle as read.
 */

import type { Pt } from './draft-types.js';
import type { OpeningRect } from './opening-symbols.js';

/** A wall band wider than this (metres) is not one straight wall seen in plan: an L or a T of walls, whose rectangle says nothing. */
const MAX_BAND = 1.2;
/** The most (radians) an axis may turn the footprint's rectangle: past it, it is not this door's axis (a host found wrongly). */
const MAX_TURN = (20 * Math.PI) / 180;

const unit = (p: Pt): Pt | null => {
  const l = Math.hypot(p.x, p.y);
  return l < 1e-9 ? null : { x: p.x / l, y: p.y / l };
};

/** How far `a` is turned from the line of `b`, either way along it (0 to pi/2). */
const turn = (a: Pt, b: Pt): number => Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y)));

/** The axis a door's symbol runs along: the host wall's, else the placement's X, each only near the footprint's; null keeps the footprint's. */
export function doorAxis(read: OpeningRect, wall: OpeningRect | null, placementX: Pt | null): Pt | null {
  const candidates = [wall && wall.depth <= MAX_BAND && wall.width > wall.depth ? wall.u : null, placementX ? unit(placementX) : null];
  for (const axis of candidates) if (axis && turn(axis, read.u) <= MAX_TURN) return axis;
  return null;
}

/**
 * The rectangle round `points` with its sides along `axis` and across it, in `rectOfHull`'s orientation (u towards +x, or +y, n its
 * left normal); its width runs along the axis.
 */
export function rectAlong(points: Iterable<Pt>, axis: Pt): OpeningRect | null {
  let u = unit(axis);
  if (!u) return null;
  if (u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y < 0)) u = { x: -u.x, y: -u.y };
  const n = { x: -u.y, y: u.x };
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const p of points) {
    const s = p.x * u.x + p.y * u.y, t = p.x * n.x + p.y * n.y;
    if (s < s0) s0 = s;
    if (s > s1) s1 = s;
    if (t < t0) t0 = t;
    if (t > t1) t1 = t;
  }
  if (!(s1 - s0 > 1e-6)) return null;
  const cs = (s0 + s1) / 2, ct = (t0 + t1) / 2;
  return { c: { x: u.x * cs + n.x * ct, y: u.y * cs + n.y * ct }, u, n, width: s1 - s0, depth: t1 - t0 };
}
