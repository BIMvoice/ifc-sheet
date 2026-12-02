/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The shape of the leader a dimension's figure carries when it is moved off its line (#975, #1018): none, a straight line (what every
 * drawing had before the setting), or an arc. The drawing (`dimension-figure.ts`) and the figure placement that judges which leaders
 * cross a figure (`layoutFacade`, `figure-layout.ts`) take the leader's pieces from here, so they judge the line that is drawn.
 *
 * The arc leaves the dimension line square to it and turns toward the figure: a circular arc, tangent to the line's normal where it
 * starts, through the leader's end, so a writer can store it as one exact arc (a DXF ARC entity). An arc of a circle can do that only
 * while it turns at most a quarter: when the figure is further along the line than across it, the arc turns a full quarter with the
 * radius of the distance across, and a straight piece runs on along the line to the figure.
 */

import type { Pt } from './draft-types.js';

export type FigureLeader = 'straight' | 'arc' | 'none';

export const FIGURE_LEADERS: readonly FigureLeader[] = ['straight', 'arc', 'none'];

/** The pieces of a leader: the points an arc is stroked by (empty without one), then the straight piece (null without one). */
export interface LeaderPieces {
  arc: Pt[];
  line: { a: Pt; b: Pt } | null;
}

/** Steps an arc is stroked by: 3.75° each, as every other arc of a drawing (`arcPoints`). */
const ARC_STEP = Math.PI / 48;

/**
 * The leader of `kind` from `from` (on the dimension line) to `to` (the figure's near edge), `along` the dimension line's direction.
 * A straight one is the segment; an arc as described above, or the segment when the figure is straight across from where it starts or
 * on the line itself (an arc cannot leave the line square and reach it).
 */
export function leaderPieces(kind: FigureLeader | undefined, from: Pt, to: Pt, along: Pt): LeaderPieces {
  if (kind === 'none') return { arc: [], line: null };
  const straight: LeaderPieces = { arc: [], line: { a: from, b: to } };
  if (kind !== 'arc') return straight;
  const len = Math.hypot(along.x, along.y) || 1;
  const u = { x: along.x / len, y: along.y / len }, n = { x: -u.y, y: u.x };
  const dx = to.x - from.x, dy = to.y - from.y;
  const q = dx * u.x + dy * u.y, p = dx * n.x + dy * n.y;
  const tiny = 1e-9 * Math.max(1, Math.hypot(dx, dy));
  if (Math.abs(p) <= tiny || Math.abs(q) <= tiny) return straight;
  const su = Math.sign(q), sn = Math.sign(p);
  // Within a quarter: the circle through both ends tangent to the normal at the start. Beyond it: a quarter of radius |p|.
  const quarter = Math.abs(q) > Math.abs(p);
  const r = quarter ? Math.abs(p) : (p * p + q * q) / (2 * Math.abs(q));
  const c = { x: from.x + u.x * su * r, y: from.y + u.y * su * r };
  const end = quarter ? { x: c.x + n.x * sn * r, y: c.y + n.y * sn * r } : to;
  const a0 = Math.atan2(from.y - c.y, from.x - c.x);
  let sweep = Math.atan2(end.y - c.y, end.x - c.x) - a0;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const steps = Math.max(2, Math.ceil(Math.abs(sweep) / ARC_STEP));
  const arc = Array.from({ length: steps + 1 }, (_, i) => {
    if (i === 0) return from;
    if (i === steps) return end;
    const t = a0 + (sweep * i) / steps;
    return { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) };
  });
  return { arc, line: quarter && Math.hypot(to.x - end.x, to.y - end.y) > tiny ? { a: end, b: to } : null };
}

/** The pieces of a leader as segments: the arc's chords, then the straight piece. */
export function leaderSegments(pieces: LeaderPieces): { a: Pt; b: Pt }[] {
  return [...pieces.arc.slice(1).map((b, i) => ({ a: pieces.arc[i], b })), ...(pieces.line ? [pieces.line] : [])];
}

/**
 * The circle a run of points sampled from one arc lies on, and its start and end angles counter-clockwise (degrees, y up): what a DXF
 * ARC stores. Fitted to every point (least squares), so a run whose points were rounded on the way (an SVG path's two decimals) still
 * gives the circle it was sampled from; null for a run that is not curved.
 */
export function arcThrough(pts: readonly Pt[]): { c: Pt; r: number; startDeg: number; endDeg: number } | null {
  if (pts.length < 3) return null;
  const a = pts[0], m = pts[Math.floor(pts.length / 2)], e = pts[pts.length - 1];
  const turn = (m.x - a.x) * (e.y - a.y) - (m.y - a.y) * (e.x - a.x);
  const span = Math.hypot(e.x - a.x, e.y - a.y);
  if (span < 1e-12 || Math.abs(turn) < 1e-9 * span * span) return null;
  // x² + y² + D x + E y + F = 0, about the run's first point so the sums stay small.
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, sxz = 0, syz = 0, sz = 0;
  for (const p of pts) {
    const x = p.x - a.x, y = p.y - a.y, z = x * x + y * y;
    sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y; sxz += x * z; syz += y * z; sz += z;
  }
  const n = pts.length;
  // [sxx sxy sx; sxy syy sy; sx sy n] [D E F] = -[sxz syz sz], by Cramer's rule.
  const det3 = (m: readonly number[]) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  const M = [sxx, sxy, sx, sxy, syy, sy, sx, sy, n], b = [-sxz, -syz, -sz];
  const d = det3(M);
  if (Math.abs(d) < 1e-18) return null;
  const col = (k: number) => det3(M.map((v, i) => (i % 3 === k ? b[Math.floor(i / 3)] : v))) / d;
  const [D, E, F] = [col(0), col(1), col(2)];
  const c = { x: a.x - D / 2, y: a.y - E / 2 };
  const r = Math.sqrt(Math.max(0, (D * D + E * E) / 4 - F));
  const deg = (p: Pt) => ((Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 360) % 360;
  // Counter-clockwise from the first point to the last when the run turns left (y up); else the arc is the one from the last to the first.
  const ccw = turn > 0;
  return { c, r, startDeg: deg(ccw ? a : e), endDeg: deg(ccw ? e : a) };
}
