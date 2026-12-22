/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The lines of one pen joined end to end for a DXF. A drawing's lines come as separate segments, and written so, a wall was as many loose
 * two-point polylines as it has edges: nothing to pick or offset as one, and a large set was mostly entity headers (212 MB for a large model of 28 sheets).
 *
 * Points are compared as the file prints them, so a join never moves a line: two ends are one point when they print the same. Where just two
 * ends meet they are joined; where three meet, the two that run straight on are (a T: the wall's line goes through, the other ends on it).
 * Four and more are left apart, as which belongs to which is not known there. A chain that comes back to its start is a closed outline.
 */

/** A vertex as printed. */
export type PrintedVertex = readonly [x: string, y: string];
export interface PrintedRun { pts: readonly PrintedVertex[]; closed: boolean }

/** The sine under which two directions at a T are one straight line: some print rounding on a short segment, never a real corner. */
const STRAIGHT_SINE = 1e-3;

const keyOf = (v: PrintedVertex): string => `${v[0]} ${v[1]}`;

/** An end of an open run: `2 × run` its first vertex, `2 × run + 1` its last. */
const endVertex = (runs: readonly PrintedRun[], end: number): PrintedVertex => (end & 1 ? runs[end >> 1].pts.at(-1)! : runs[end >> 1].pts[0]);

/** The sine of the angle between two ends' directions when they run straight on through their shared point; null when they turn. */
function straightSine(runs: readonly PrintedRun[], a: number, b: number): number | null {
  const away = (end: number) => {
    const at = endVertex(runs, end), { pts } = runs[end >> 1];
    const next = end & 1 ? pts[pts.length - 2] : pts[1];
    const x = Number(next[0]) - Number(at[0]), y = Number(next[1]) - Number(at[1]), l = Math.hypot(x, y);
    return { x: x / l, y: y / l };
  };
  const u = away(a), v = away(b);
  const sine = Math.abs(u.x * v.y - u.y * v.x);
  return u.x * v.x + u.y * v.y < 0 && sine < STRAIGHT_SINE ? sine : null;
}

/** Without the vertices a horizontal or vertical line only passes through: such a line joined from pieces is one segment again. */
function withoutStraightVertices(pts: readonly PrintedVertex[], closed: boolean): PrintedVertex[] {
  const passes = (a: PrintedVertex, b: PrintedVertex, c: PrintedVertex): boolean => {
    const ux = Number(b[0]) - Number(a[0]), uy = Number(b[1]) - Number(a[1]), vx = Number(c[0]) - Number(b[0]), vy = Number(c[1]) - Number(b[1]);
    // Along an axis only: there the printed numbers say it exactly, and dropping a vertex cannot bend the line.
    return (a[0] === b[0] && b[0] === c[0] && uy * vy > 0) || (a[1] === b[1] && b[1] === c[1] && ux * vx > 0);
  };
  const out: PrintedVertex[] = [];
  for (const p of pts) {
    while (out.length > 1 && passes(out[out.length - 2], out[out.length - 1], p)) out.pop();
    out.push(p);
  }
  while (closed && out.length > 3 && passes(out[out.length - 2], out[out.length - 1], out[0])) out.pop();
  while (closed && out.length > 3 && passes(out[out.length - 1], out[0], out[1])) out.shift();
  return out;
}

/**
 * `runs` (one pen's, every open one of two vertices or more, no vertex repeated) joined where their ends meet, in the order of the first run of each chain. Closed runs
 * pass through, and so does a segment drawn twice, once.
 */
export function joinRuns(runs: readonly PrintedRun[]): PrintedRun[] {
  const drawn = new Set<string>();
  const list = runs.filter((r) => {
    if (r.closed || r.pts.length !== 2) return true;
    const a = keyOf(r.pts[0]), b = keyOf(r.pts[1]), key = a < b ? `${a}|${b}` : `${b}|${a}`;
    return drawn.has(key) ? false : (drawn.add(key), true);
  });
  const meeting = new Map<string, number[]>();
  list.forEach((r, i) => {
    if (r.closed) return;
    for (const end of [2 * i, 2 * i + 1]) {
      const key = keyOf(endVertex(list, end)), ends = meeting.get(key);
      if (ends) ends.push(end);
      else meeting.set(key, [end]);
    }
  });
  /** The end each end goes on from, -1 where a chain stops. */
  const mate = new Int32Array(2 * list.length).fill(-1);
  const pair = (a: number, b: number) => { mate[a] = b; mate[b] = a; };
  for (const ends of meeting.values()) {
    if (ends.length === 2) pair(ends[0], ends[1]);
    else if (ends.length === 3) {
      const straight = [[0, 1], [0, 2], [1, 2]].map(([a, b]) => ({ a: ends[a], b: ends[b], sine: straightSine(list, ends[a], ends[b]) })).filter((s) => s.sine !== null).sort((s, t) => s.sine! - t.sine!)[0];
      if (straight) pair(straight.a, straight.b);
    }
  }
  const done = new Uint8Array(list.length);
  const out: PrintedRun[] = [];
  list.forEach((run, i) => {
    if (done[i]) return;
    if (run.closed) { out.push(run); return; }
    // Back to where the chain starts, or once round when it has no end.
    let from = 2 * i;
    while (mate[from] >= 0 && mate[from] >> 1 !== i) from = mate[from] ^ 1;
    if (mate[from] >= 0) from = 2 * i;
    const pts: PrintedVertex[] = [];
    let end = from;
    for (;;) {
      const at = end >> 1, along = end & 1 ? [...list[at].pts].reverse() : list[at].pts;
      for (let k = pts.length ? 1 : 0; k < along.length; k++) pts.push(along[k]);
      done[at] = 1;
      const next = mate[end ^ 1];
      if (next < 0 || done[next >> 1]) break;
      end = next;
    }
    const closed = pts.length > 3 && keyOf(pts[0]) === keyOf(pts[pts.length - 1]);
    if (closed) pts.pop();
    out.push({ pts: withoutStraightVertices(pts, closed), closed });
  });
  return out;
}
