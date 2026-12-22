/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ridges, hips and valleys between the pieces of a roof seen from above. A gable roof built as two `IfcSlab` ROOF
 * pieces is drawn above a plan's cut as the outline of their united footprint (`roof-overhead.ts`); the union drops the
 * line where the two slopes meet, and the roof reads as a flat box. That line is taken from the geometry, never from a
 * bounding box: an edge of one piece's upper surface that lies on an edge of another piece's upper surface (within
 * `TOUCH`), where the two surfaces fold (`MIN_FOLD`). Two flat slabs side by side do not fold, and their seam stays
 * undrawn. Nor is the seam between two facets of a curved roof a ridge: a sample model's barrel vaults, 21 slabs, fold
 * 7.5 to 8.6 degrees from one to the next (and their upper edges do not touch, so nothing is drawn there either).
 *
 * World coordinates, Y up; a line in plan is `(x, z)`, as a downward plan projects (`projectTo2D` on `y`).
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { Pt2 } from './cut-join.js';

type V3 = readonly [number, number, number];

/** An edge of a piece's upper surface, with the unit normal of the upward face it borders. */
export interface TopEdge {
  a: V3;
  b: V3;
  normal: V3;
}

/** A line in plan, `(x, z)`. */
export interface PlanSegment {
  start: Pt2;
  end: Pt2;
}

/** A face is upward when its normal leans up by more than this (a slab's side, vertical, is not). */
const UP = 0.05;
/** How close two pieces' edges must be to touch (metres). */
const TOUCH = 0.01;
/** Two upper faces fold when their normals differ by more than this (radians): a gable, a hip or a valley does. */
const MIN_FOLD = (15 * Math.PI) / 180;
/** A shared stretch shorter than this, in plan, is a corner, not a line (metres). */
const MIN_LENGTH = 0.05;
/** Vertex positions are matched on this grid (metres). */
const GRID = 1e-4;
/** A piece with more triangles than this is not searched for its edges. */
const MAX_TRIANGLES = 600;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const at = (a: V3, d: V3, t: number): V3 => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];

/**
 * The boundary edges of the upper surface of the meshes of one roof piece: the edges of its upward triangles that no
 * other upward triangle of the piece shares. A slab's thickness, its underside and its fascia are left out. Empty for a
 * piece too large to search.
 */
export function topEdgesOf(meshes: readonly MeshData[]): TopEdge[] {
  if (meshes.reduce((n, m) => n + m.indices.length / 3, 0) > MAX_TRIANGLES) return [];
  const edges = new Map<string, { a: V3; b: V3; normal: V3; count: number }>();
  const key = (p: V3) => p.map((c) => Math.round(c / GRID)).join(',');
  for (const mesh of meshes) {
    const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
    const p = mesh.positions;
    const vertex = (v: number): V3 => [p[v * 3] + ox, p[v * 3 + 1] + oy, p[v * 3 + 2] + oz];
    for (let t = 0; t + 2 < mesh.indices.length; t += 3) {
      const tri = [vertex(mesh.indices[t]), vertex(mesh.indices[t + 1]), vertex(mesh.indices[t + 2])];
      const n = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]));
      const length = norm(n);
      if (length === 0 || n[1] / length <= UP) continue;
      const normal: V3 = [n[0] / length, n[1] / length, n[2] / length];
      for (let i = 0; i < 3; i++) {
        const a = tri[i], b = tri[(i + 1) % 3];
        const ka = key(a), kb = key(b);
        if (ka === kb) continue;
        const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        const held = edges.get(k);
        if (held) held.count++; else edges.set(k, { a, b, normal, count: 1 });
      }
    }
  }
  return [...edges.values()].filter((e) => e.count === 1).map(({ a, b, normal }) => ({ a, b, normal }));
}

/** The stretch of `e` that `f` lies along (both within `TOUCH` of the same line), as a plan segment; null if none. */
function sharedStretch(e: TopEdge, f: TopEdge): PlanSegment | null {
  const d = sub(e.b, e.a);
  const length = norm(d);
  if (length === 0) return null;
  const u: V3 = [d[0] / length, d[1] / length, d[2] / length];
  const off = (p: V3) => norm(cross(sub(p, e.a), u));
  if (off(f.a) > TOUCH || off(f.b) > TOUCH) return null;
  const ta = dot(sub(f.a, e.a), u), tb = dot(sub(f.b, e.a), u);
  const from = Math.max(0, Math.min(ta, tb)), to = Math.min(length, Math.max(ta, tb));
  if (to <= from) return null;
  const s = at(e.a, u, from), t = at(e.a, u, to);
  if (Math.hypot(t[0] - s[0], t[2] - s[2]) < MIN_LENGTH) return null;
  return { start: { x: s[0], y: s[2] }, end: { x: t[0], y: t[2] } };
}

const folds = (e: TopEdge, f: TopEdge): boolean => Math.acos(Math.max(-1, Math.min(1, dot(e.normal, f.normal)))) > MIN_FOLD;

/**
 * The lines in plan where the upper surfaces of two different pieces (`pieces[i]`, `topEdgesOf`) meet and fold: the
 * ridges, hips and valleys between them. Each comes with the index of the first of the two pieces.
 */
export function foldsBetween(pieces: readonly (readonly TopEdge[])[]): { piece: number; segment: PlanSegment }[] {
  const out: { piece: number; segment: PlanSegment }[] = [];
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      for (const e of pieces[i]) {
        for (const f of pieces[j]) {
          if (!folds(e, f)) continue;
          const segment = sharedStretch(e, f);
          if (segment) out.push({ piece: i, segment });
        }
      }
    }
  }
  return out;
}
