/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The depth along a line as breakpoints, for `outline-depth.ts`: where no face was met, in front of the cut, thinned. */

/** Breakpoints `[t, depth]` along a line (t from 0 to 1), its depth linear between them. */
export type Points = [number, number][];

/** `points` at depth `fallback` where no face was met. */
export function withFallback(points: Points, fallback: number): Points {
  return points.map(([t, d]) => [t, Number.isNaN(d) ? fallback : d]);
}

/**
 * View depth is never negative (0 is the cut plane): clamp, inserting the
 * point where a piece crosses 0 so the clamped chord stays in front.
 */
export function clampToCut(points: Points): Points {
  const out: Points = [];
  for (let i = 0; i < points.length; i++) {
    const [t, d] = points[i];
    if (i > 0) {
      const [tp, dp] = points[i - 1];
      if ((dp < 0) !== (d < 0) && dp !== d) out.push([tp + (t - tp) * (dp / (dp - d)), 0]);
    }
    out.push([t, Math.max(0, d)]);
  }
  return out;
}

/**
 * Drop breakpoints while the longer chord stays at or in front of every point it skips.
 *
 * The chord from point i may take any slope that keeps each point it skips: at most `(dk + slack - di) / (tk - ti)` for
 * each, and with a `tolerance` at least `(dk - tolerance - di) / (tk - ti)`. Those bounds grow by one point per longer
 * chord, so a chord whose slope is inside them, by more than the rounding of {@link chordKeeps}, keeps every point
 * without reading them again; only a chord at or past a bound is read point by point, by `chordKeeps` as before. The
 * same points are dropped, and a run of n points costs n steps, not n² (#863: a long outline's depth has thousands).
 */
export function simplify(points: Points, tolerance?: number): Points {
  const out: Points = [points[0]];
  let most = 0;
  for (const p of points) most = Math.max(most, Math.abs(p[1]));
  // More than `chordKeeps` and the bounds below can round by, between them, on depths of this size.
  const rounding = 64 * Number.EPSILON * (most + 1);
  const slack = tolerance ?? CHORD_SLACK;
  let i = 0;
  while (i < points.length - 1) {
    const [ti, di] = points[i];
    let j = i + 1;
    let below = Infinity, above = -Infinity;
    while (j + 1 < points.length) {
      const [tk, dk] = points[j];
      below = Math.min(below, (dk + slack - di - rounding) / (tk - ti));
      if (tolerance !== undefined) above = Math.max(above, (dk - tolerance - di + rounding) / (tk - ti));
      const [tj, dj] = points[j + 1];
      const slope = (dj - di) / (tj - ti);
      if (!((slope <= below && slope >= above) || chordKeeps(points, i, j + 1, tolerance))) break;
      j++;
    }
    out.push(points[j]);
    i = j;
  }
  return out;
}

/** How far behind a point a chord may pass and still keep it, without a tolerance. */
const CHORD_SLACK = 1e-9;

/** Whether the chord from point i to point j stays in front of every point between, or with `tolerance` within it either way. */
function chordKeeps(points: Points, i: number, j: number, tolerance?: number): boolean {
  const [ti, di] = points[i];
  const [tj, dj] = points[j];
  for (let k = i + 1; k < j; k++) {
    const [tk, dk] = points[k];
    const chord = di + (dj - di) * ((tk - ti) / (tj - ti));
    if (tolerance === undefined ? chord > dk + CHORD_SLACK : Math.abs(chord - dk) > tolerance) return false;
  }
  return true;
}
