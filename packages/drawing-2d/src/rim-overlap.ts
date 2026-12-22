/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What is left of a surface's rim edges where two of them lie on one line with their faces on opposite sides: there the
 * surface goes on, and the edge is no rim.
 *
 * Edges weld vertex to vertex, so two patches of one ground whose shared side is split differently (0 to 10 on one, 0 to
 * 5 to 10 on the other: a T-junction) share no edge, and each side's edges came out as rim. Here the rim edges are
 * grouped by the line they lie on (direction, then offset, each within a tolerance), sorted along it, and swept once:
 * a stretch one side covers alone stays rim, a stretch both cover is handed back as facing, for the caller to draw as a
 * fold or not at all. Near O(n log n) in the edges; no edge is compared with every other.
 */

import type { Vec3 } from './types.js';
import { vec3Cross, vec3Dot, vec3Normalize, vec3Sub } from './math.js';

/** A rim edge: its ends, and a point of its one face off the edge, which says the side the surface lies on. */
export interface RimEdge { a: Vec3; b: Vec3; inside: Vec3 }

/** A stretch of a rim edge, `from` to `to` along it (0 at `a`, 1 at `b`); `facing` is the edge whose face meets it there from the other side. */
export interface RimPiece { from: number; to: number; facing?: number }

/** How far the direction of two edges may differ (as the terms of the outer product of their unit vectors) on one line. */
const DIRECTION_TOLERANCE = 5e-4;
/** How far apart (metres) two edges of one direction may lie on one line. */
const OFFSET_TOLERANCE = 5e-4;
/** A stretch along a line shorter than this (metres) is none, and ends closer than this are one. */
const ALONG_TOLERANCE = 2e-4;
/** Cells per tolerance: a value is looked for in the next cell too only within a tolerance of it, an eighth of a cell. */
const CELL = 8;

/**
 * For each of `edges`, the stretches of it to draw: all of it for an edge no other faces. Seen along `view`: the side an
 * edge's face lies on is told in the drawing, so a ground's top and a wall face below its rim are not taken to meet.
 */
export function rimPieces(edges: readonly RimEdge[], view: Vec3): RimPiece[][] {
  const pieces = edges.map((): RimPiece[] => [{ from: 0, to: 1 }]);
  const live: number[] = [];
  const directions: Vec3[] = [];
  const lengths: number[] = [];
  for (let i = 0; i < edges.length; i++) {
    const along = vec3Sub(edges[i].b, edges[i].a);
    const length = Math.hypot(along.x, along.y, along.z);
    if (!(length > ALONG_TOLERANCE)) continue;
    live.push(i); directions.push(vec3Normalize(along)); lengths.push(length);
  }
  if (live.length < 2) return pieces;

  // The outer product of a direction with itself is the same for both ways along a line.
  const signature = (i: number, k: number): number => {
    const d = directions[i];
    return k === 0 ? d.x * d.x : k === 1 ? d.y * d.y : k === 2 ? d.z * d.z : k === 3 ? d.x * d.y : k === 4 ? d.x * d.z : d.y * d.z;
  };
  for (const parallel of groupsOf(clusters(live.length, 6, signature, DIRECTION_TOLERANCE))) {
    if (parallel.length < 2) continue;
    // The longest edge's direction is the best known, and stands for the group's.
    let longest = parallel[0];
    for (const i of parallel) if (lengths[i] > lengths[longest]) longest = i;
    const d = directions[longest];
    const off = Math.abs(d.x) <= Math.abs(d.y) && Math.abs(d.x) <= Math.abs(d.z) ? { x: 1, y: 0, z: 0 } : Math.abs(d.y) <= Math.abs(d.z) ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
    const u = vec3Normalize(vec3Cross(d, off));
    const v = vec3Cross(d, u);
    const offset = (i: number, k: number): number => {
      const { a, b } = edges[live[parallel[i]]];
      const axis = k === 0 ? u : v;
      return (vec3Dot(a, axis) + vec3Dot(b, axis)) / 2;
    };
    for (const line of groupsOf(clusters(parallel.length, 2, offset, OFFSET_TOLERANCE))) {
      if (line.length > 1) sweep(line.map((i) => live[parallel[i]]), edges, d, view, pieces);
    }
  }
  return pieces;
}

/** The edges of one line, by index into `edges`: replaces their `pieces` when faces lie on both sides of the line. */
function sweep(members: number[], edges: readonly RimEdge[], d: Vec3, view: Vec3, pieces: RimPiece[][]): void {
  const n = members.length;
  const ta = new Float64Array(n), tb = new Float64Array(n), side = new Uint8Array(n);
  let sides = 0;
  for (let m = 0; m < n; m++) {
    const { a, b, inside } = edges[members[m]];
    ta[m] = vec3Dot(a, d); tb[m] = vec3Dot(b, d);
    side[m] = vec3Dot(vec3Cross(d, vec3Sub(inside, a)), view) >= 0 ? 1 : 0;
    sides |= 1 << side[m];
  }
  if (sides !== 3) return; // every face on one side: an outer rim in several edges
  const lo = (m: number) => Math.min(ta[m], tb[m]), hi = (m: number) => Math.max(ta[m], tb[m]);
  const order = Array.from({ length: n }, (_, m) => m).sort((p, q) => lo(p) - lo(q));
  const ends = new Float64Array(2 * n);
  for (let m = 0; m < n; m++) { ends[2 * m] = ta[m]; ends[2 * m + 1] = tb[m]; }
  ends.sort();
  const stops: number[] = [];
  for (const x of ends) if (stops.length === 0 || x > stops[stops.length - 1] + ALONG_TOLERANCE) stops.push(x);

  for (const m of order) pieces[members[m]] = [];
  // Of the edges begun so far on each side, the one reaching farthest: it covers a stretch if any does.
  const cover = [-1, -1];
  const reach = [-Infinity, -Infinity];
  let next = 0;
  let last: { owner: number; facing: number; stop: number; piece: RimPiece } | null = null;
  for (let s = 0; s + 1 < stops.length; s++) {
    const x0 = stops[s], x1 = stops[s + 1];
    for (; next < n && lo(order[next]) <= x0 + ALONG_TOLERANCE; next++) {
      const m = order[next];
      if (hi(m) > reach[side[m]]) { reach[side[m]] = hi(m); cover[side[m]] = m; }
    }
    const left = reach[1] >= x1 - ALONG_TOLERANCE, right = reach[0] >= x1 - ALONG_TOLERANCE;
    if (!left && !right) continue;
    const owner = left ? cover[1] : cover[0];
    const facing = left && right ? cover[0] : -1;
    // Where along the owner: its own ends exactly, so an edge nothing faces is drawn as it was.
    const at = (x: number): number => (Math.abs(x - ta[owner]) <= ALONG_TOLERANCE ? 0 : Math.abs(x - tb[owner]) <= ALONG_TOLERANCE ? 1
      : Math.max(0, Math.min(1, (x - ta[owner]) / (tb[owner] - ta[owner]))));
    const t0 = at(x0), t1 = at(x1);
    if (last && last.owner === owner && last.facing === facing && last.stop === s) {
      last.piece.from = Math.min(last.piece.from, t0, t1); last.piece.to = Math.max(last.piece.to, t0, t1); last.stop = s + 1;
      continue;
    }
    const piece: RimPiece = { from: Math.min(t0, t1), to: Math.max(t0, t1) };
    if (facing >= 0) piece.facing = members[facing];
    pieces[members[owner]].push(piece);
    last = { owner, facing, stop: s + 1, piece };
  }
}

/** The members of each group, given each item's group. */
function groupsOf(group: Int32Array): number[][] {
  const held = new Map<number, number[]>();
  for (let i = 0; i < group.length; i++) {
    const list = held.get(group[i]);
    if (list) list.push(i); else held.set(group[i], [i]);
  }
  return Array.from(held.values());
}

/**
 * A group for each of `count` items, such that two items whose `dims` values are all within `tolerance` share one. Each
 * item is put in the cell of its values, and cells are joined where an item lies within the tolerance of the next one,
 * so no two items are compared. Items farther apart, up to a cell or a chain of close items, may share a group too.
 */
function clusters(count: number, dims: number, value: (i: number, k: number) => number, tolerance: number): Int32Array {
  const cell = CELL * tolerance;
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const find = (x: number): number => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  };
  const own = new Int32Array(count);
  const q = new Array<number>(dims).fill(0);
  const read = (i: number): void => { for (let k = 0; k < dims; k++) q[k] = Math.round(value(i, k) / cell); };
  for (let i = 0; i < count; i++) {
    read(i);
    const key = q.join(',');
    let id = ids.get(key);
    if (id === undefined) { id = parent.length; parent.push(id); ids.set(key, id); }
    own[i] = id;
  }
  const near: number[] = [], step: number[] = [];
  for (let i = 0; i < count; i++) {
    read(i);
    near.length = 0; step.length = 0;
    for (let k = 0; k < dims; k++) {
      const past = value(i, k) / cell - q[k]; // -0.5 to 0.5 across the cell
      if (Math.abs(past) > 0.5 - 1 / CELL) { near.push(k); step.push(past > 0 ? 1 : -1); }
    }
    for (let mask = 1; mask < 1 << near.length; mask++) {
      for (let j = 0; j < near.length; j++) if (mask & (1 << j)) q[near[j]] += step[j];
      const id = ids.get(q.join(','));
      for (let j = 0; j < near.length; j++) if (mask & (1 << j)) q[near[j]] -= step[j];
      if (id !== undefined) parent[find(id)] = find(own[i]);
    }
  }
  return own.map(find);
}
