/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The meshes of one drawing that are the same body in another place (#913).
 *
 * A model of repeated parts (props, screws, plates) maps a few dozen bodies tens of thousands of times, and the mesher
 * writes every occurrence out as a mesh of its own. Seen along one direction, two occurrences that differ by a move only
 * have the same outline, moved, and the same depth along it, moved: both are worked out once, for the first.
 *
 * Two meshes are the same body when they have the same triangles over the same vertices, every vertex moved by the same
 * vector to within what their f32 coordinates round by. Nothing is read from the file's mapped items: a turned, mirrored
 * or scaled occurrence has other vertices and is its own body, as is one the cut runs through at another height.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { Vec3 } from './types.js';

/** The first mesh met of a body. */
export interface RepeatedBody {
  readonly mesh: MeshData;
  /** What a vertex of a copy can be off the body's by: four roundings of its f32 coordinates. */
  readonly tolerance: number;
  /** Per axis copies must round alike along, how the body's own vertices round along it (`roundsAlike`). */
  order?: Map<Axis, AxisOrder | null>;
}

/**
 * The body's vertices in order of their f32 world coordinate along one axis, and for each one after the first whether it
 * is apart from the one before (1) or at its coordinate (0). Null when two of them are nearer than `MIN_APART` and not at
 * one coordinate: no copy rounds alike along that axis. Worked out once per body, not once per copy held against it.
 */
interface AxisOrder {
  readonly vertices: Int32Array;
  readonly apart: Uint8Array;
}

type Axis = 'x' | 'y' | 'z';

/** What is asked of a copy besides being the same body moved. */
export interface CopyRules {
  /** Not moved along this axis at all, not even by a rounding. */
  level?: Axis;
  /** Along these axes, vertices at one f32 world coordinate stay at one, and others stay apart (`roundsAlike`). */
  rounds?: readonly Axis[];
}

/** A mesh as a body, moved by `offset` (model units, zero for the body's first mesh). */
export interface PlacedBody {
  body: RepeatedBody;
  offset: Vec3;
}

/** Coarser than any rounding: the key only has to bring copies together, `sameBody` decides. */
const KEY_GRID = 1e-3;
/** Coordinates too large for f32 to hold a body to this (metres) are never matched. */
const MAX_TOLERANCE = 1e-5;

/** Bodies of one key kept: meshes told apart only by how they round would otherwise each be held against all before it. */
const MOST_ALIKE = 8;

export class RepeatedBodies {
  private readonly bodies = new Map<string, RepeatedBody[]>();

  constructor(private readonly rules: CopyRules = {}) {}

  /** The body `mesh` is, found among those met before or added as a new one. */
  place(mesh: MeshData): PlacedBody {
    const key = bodyKey(mesh, this.rules.level);
    const met = this.bodies.get(key);
    for (const body of met ?? []) {
      const offset = moveTo(body, mesh, this.rules.level);
      if (offset && (this.rules.rounds ?? []).every((axis) => roundsAlike(body, mesh, axis))) return { body, offset };
    }
    const body: RepeatedBody = { mesh, tolerance: roundingOf(mesh) };
    if (!met) this.bodies.set(key, [body]);
    else if (met.length < MOST_ALIKE) met.push(body);
    return { body, offset: { x: 0, y: 0, z: 0 } };
  }
}

/** The most four roundings to f32 of coordinates as large as `mesh`'s come to. */
function roundingOf({ positions }: MeshData): number {
  let most = 0;
  for (let i = 0; i < positions.length; i++) most = Math.max(most, Math.abs(positions[i]));
  return most * 2 ** -22;
}

/** Vertices nearer than this along an axis (metres), and not at one coordinate, may round to one elsewhere (`roundsAlike`). */
const MIN_APART = 2e-5;

const AXIS = { x: 0, y: 1, z: 2 } as const;

/** Counts, a hash of the triangles, and a few vertices relative to the first on a coarse grid. */
function bodyKey({ positions, indices, origin }: MeshData, level?: Axis): string {
  let hash = 2166136261;
  for (let i = 0; i < indices.length; i++) hash = Math.imul(hash ^ indices[i], 16777619);
  const n = Math.floor(positions.length / 3);
  let key = `${positions.length}:${indices.length}:${hash}`;
  for (const at of [Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1]) {
    for (let k = 0; k < 3; k++) key += `:${Math.round((positions[at * 3 + k] - positions[k]) / KEY_GRID)}`;
  }
  const k = level && AXIS[level];
  return k === undefined ? key : `${key}@${origin?.[k] ?? 0}:${positions[k]}`;
}

/** The move from `body`'s first mesh to `mesh`, or null when `mesh` is not the same body moved (and, with `level`, kept along it). */
function moveTo({ mesh: first, tolerance }: RepeatedBody, mesh: MeshData, level?: Axis): Vec3 | null {
  if (!(tolerance <= MAX_TOLERANCE)) return null;
  const a = first.positions, b = mesh.positions;
  if (a.length !== b.length || first.indices.length !== mesh.indices.length || a.length < 3) return null;
  const from = first.origin ?? [0, 0, 0], to = mesh.origin ?? [0, 0, 0];
  const tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
  for (let i = 0; i + 2 < a.length; i += 3) {
    // Written so that a NaN is no match.
    if (!(Math.abs(b[i] - a[i] - tx) <= tolerance && Math.abs(b[i + 1] - a[i + 1] - ty) <= tolerance && Math.abs(b[i + 2] - a[i + 2] - tz) <= tolerance)) return null;
  }
  if (level) {
    const k = AXIS[level];
    if (from[k] !== to[k]) return null;
    for (let i = k; i < a.length; i += 3) if (a[i] !== b[i]) return null;
  }
  for (let i = 0; i < first.indices.length; i++) if (first.indices[i] !== mesh.indices[i]) return null;
  return { x: to[0] - from[0] + tx, y: to[1] - from[1] + ty, z: to[2] - from[2] + tz };
}

/**
 * Whether the vertices of `mesh` come out of rounding to f32 world coordinates along `axis` as the body's do: equal where
 * the body's are equal, apart where they are not. Points within a few roundings fall on one f32 coordinate in one place
 * and on two in another, and which of two the outline takes for its corner is the place's too: a body with any is not
 * shared (its own lines, or another mesh's, are told to cover each other by 1e-7).
 */
function roundsAlike(body: RepeatedBody, mesh: MeshData, axis: Axis): boolean {
  const k = AXIS[axis];
  body.order ??= new Map();
  let order = body.order.get(axis);
  if (order === undefined) body.order.set(axis, (order = axisOrder(body.mesh, k)));
  if (order === null) return false;
  const { vertices, apart } = order;
  const positions = mesh.positions, o = mesh.origin?.[k] ?? 0;
  let before = Math.fround(positions[vertices[0] * 3 + k] + o);
  for (let i = 1; i < vertices.length; i++) {
    const at = Math.fround(positions[vertices[i] * 3 + k] + o), is = at - before;
    if (apart[i] === 0 ? is !== 0 : !(is > MIN_APART)) return false;
    before = at;
  }
  return true;
}

/** The body's own rounding along axis `k` (`AxisOrder`), or null when no copy can round as it does. */
function axisOrder({ positions, origin }: MeshData, k: number): AxisOrder | null {
  const n = Math.floor(positions.length / 3), o = origin?.[k] ?? 0;
  const at = new Float64Array(n);
  for (let i = 0; i < n; i++) at[i] = Math.fround(positions[i * 3 + k] + o);
  const vertices = Int32Array.from({ length: n }, (_, i) => i).sort((p, q) => at[p] - at[q]);
  const apart = new Uint8Array(n);
  for (let i = 1; i < n; i++) {
    const was = at[vertices[i]] - at[vertices[i - 1]];
    if (was === 0) continue;
    // Written so that a NaN is never apart.
    if (!(was > MIN_APART)) return null;
    apart[i] = 1;
  }
  return { vertices, apart };
}
