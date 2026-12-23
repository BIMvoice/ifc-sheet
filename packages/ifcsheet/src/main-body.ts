/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a set is framed on when no storey holds anything drawn (a file of one element, a bridge, buildings with no storeys): the
 * main body of the model, so a stray element far away sizes neither a sheet nor an elevation. The main body is the box of the
 * elements that chain together from the largest one, each within `MAIN_BODY_GAP_M` of the box so far. The engine (`modelOfStores`)
 * and the app (`setExtent` in `draft-set/body.ts`) both ask here, so the two lay such a model out on the same box.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { ModelExtent } from './drawing-set.js';
import { createEntityBoundsLookup, getEntityBounds, unionEntityBounds, type BoundingBox3D, type Point3D } from './entity-bounds.js';
import { boxGap } from './framing.js';
import { withSquareFrame } from './plan-orientation.js';

/** Elements farther than this from the main body, metres, are not part of it. */
export const MAIN_BODY_GAP_M = 10;

const volume = (b: BoundingBox3D): number => (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z);
const near = (a: BoundingBox3D, b: BoundingBox3D, gap: number): boolean =>
  a.min.x - gap <= b.max.x && b.min.x - gap <= a.max.x
  && a.min.y - gap <= b.max.y && b.min.y - gap <= a.max.y
  && a.min.z - gap <= b.max.z && b.min.z - gap <= a.max.z;
const union = (a: BoundingBox3D, b: BoundingBox3D): BoundingBox3D => ({
  min: { x: Math.min(a.min.x, b.min.x), y: Math.min(a.min.y, b.min.y), z: Math.min(a.min.z, b.min.z) },
  max: { x: Math.max(a.max.x, b.max.x), y: Math.max(a.max.y, b.max.y), z: Math.max(a.max.z, b.max.z) },
});

/** The box of the main body of `boxes` and the indices of the boxes left out of it; `null` when there are none. */
export function mainBodyOf(boxes: readonly BoundingBox3D[], gap: number = MAIN_BODY_GAP_M): { bounds: BoundingBox3D; left: number[] } | null {
  if (boxes.length === 0) return null;
  let seed = 0;
  boxes.forEach((b, i) => { if (volume(b) > volume(boxes[seed])) seed = i; });
  let body = boxes[seed];
  const taken = new Array<boolean>(boxes.length).fill(false);
  taken[seed] = true;
  for (let grew = true; grew;) {
    grew = false;
    boxes.forEach((b, i) => {
      if (taken[i] || !near(body, b, gap)) return;
      taken[i] = true;
      body = union(body, b);
      grew = true;
    });
  }
  return { bounds: body, left: boxes.flatMap((_, i) => (taken[i] ? [] : [i])) };
}

/**
 * A mesh's box in the render frame, metres: its local box carried through its placement, then out of the file's absolute
 * coordinates. `MeshData.localToWorld` ends in the placement's PRE-RTC origin (see its note in `@ifc-lite/geometry` `types.ts`),
 * while the model's bounds (`CoordinateInfo.shiftedBounds`) and the mesh positions are RTC-shifted; `offset` is the difference
 * (`totalYupOffset`). `null` for a mesh that carries no local box or placement.
 */
function placedBox(mesh: MeshData, offset: Point3D): BoundingBox3D | null {
  const lb = mesh.localBounds;
  const m = mesh.localToWorld;
  if (!lb || !m || m.length < 16) return null;
  const out: BoundingBox3D = { min: { x: Infinity, y: Infinity, z: Infinity }, max: { x: -Infinity, y: -Infinity, z: -Infinity } };
  const shift = [offset.x, offset.y, offset.z];
  for (let i = 0; i < 8; i++) {
    const p = [i & 1 ? lb.max[0] : lb.min[0], i & 2 ? lb.max[1] : lb.min[1], i & 4 ? lb.max[2] : lb.min[2]];
    const w = [0, 1, 2].map((r) => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3] - shift[r]);
    out.min = { x: Math.min(out.min.x, w[0]), y: Math.min(out.min.y, w[1]), z: Math.min(out.min.z, w[2]) };
    out.max = { x: Math.max(out.max.x, w[0]), y: Math.max(out.max.y, w[1]), z: Math.max(out.max.z, w[2]) };
  }
  return Number.isFinite(out.min.x + out.max.x + out.min.y + out.max.y + out.min.z + out.max.z) ? out : null;
}

/**
 * A mesh's box in the render frame: of its vertices, else (a mesh without them) of its placed local box. A wall cut by its openings
 * carries no local box, so measured on those alone a house was framed on its openings and its elevations were cut short.
 */
const meshBox = (mesh: MeshData, offset: Point3D): BoundingBox3D | null => (mesh.positions?.length ? getEntityBounds([mesh], mesh.expressId) : placedBox(mesh, offset));

/** The box of everything in `meshes`, for a model whose geometry pass measured none (`MainBodyOptions.whole`). */
export function boxOfMeshes(meshes: MeshData[]): BoundingBox3D | null {
  return unionEntityBounds(meshes, [...new Set(meshes.map((m) => m.expressId))], () => null);
}

/** The main body of a model's meshes, as a set is measured on it. */
export interface MainBody {
  /** Its box, with the building's square frame when it is turned (`withSquareFrame`); `null` without geometry. */
  extent: ModelExtent | null;
  /** The meshes that lie apart from it (a survey marker, a far outbuilding). */
  left: MeshData[];
}

export interface MainBodyOptions {
  /** The box of everything (`CoordinateInfo.shiftedBounds`): the answer when the meshes' own boxes cannot be read or do not agree with it. */
  whole: BoundingBox3D | null;
  /** Where the render frame's origin is in the file's own coordinates, Y-up metres (`totalYupOffset`). */
  offset: Point3D;
  /** The rotation the building is drawn square to (`buildingRotationOf`), when it has one. */
  rotation?: number | null;
  /** The project setting "include far-away elements in framing": frame on everything. */
  includeFar?: boolean;
}

/** The main body of `meshes`, else the box of everything. */
export function mainBodyFrame(meshes: readonly MeshData[], { whole, offset, rotation, includeFar }: MainBodyOptions): MainBody {
  if (!whole) return { extent: null, left: [] };
  if (includeFar) return { extent: withSquareFrame(whole, meshes, rotation), left: [] };
  const boxed = meshes.flatMap((mesh) => { const box = meshBox(mesh, offset); return box ? [{ mesh, box }] : []; });
  const body = mainBodyOf(boxed.map((b) => b.box));
  // A body outside the whole box still means the placements are not in the frame the bounds are (a placement the offset does not explain): trust the bounds.
  const inside = body !== null && body.bounds.min.x >= whole.min.x - 1 && body.bounds.max.x <= whole.max.x + 1 && body.bounds.min.z >= whole.min.z - 1 && body.bounds.max.z <= whole.max.z + 1;
  const left = inside ? body.left.map((i) => boxed[i].mesh) : [];
  const apart = new Set(left);
  return { extent: withSquareFrame(inside ? body.bounds : whole, meshes.filter((m) => !apart.has(m)), rotation), left };
}

/** The elements of `ids` that lie wholly apart from `body`, farthest first, as a framing reports them (`Framing.farElements`). */
export function apartFromBody(meshes: readonly MeshData[], ids: readonly number[], body: MainBody): { key: number; distance: number }[] {
  const { extent } = body;
  if (!extent || body.left.length === 0) return [];
  const left = new Set(body.left);
  const inBody = new Set(meshes.flatMap((m) => (left.has(m) ? [] : [m.expressId])));
  const boundsOf = createEntityBoundsLookup(body.left, ids.length);
  return ids.flatMap((key) => { const box = inBody.has(key) ? null : boundsOf(key); return box ? [{ key, distance: boxGap(box, extent) }] : []; }).sort((a, b) => b.distance - a.distance);
}

/**
 * Where the one plan of a model with no storeys is cut, metres above its lowest point: mid-height, to 0.1 m, and to the millimetre in a
 * model under 2 m high, where 0.1 m can round to its very bottom and the plan is blank. At least a millimetre, so a flat model is seen from above.
 */
export function midHeight(extent: BoundingBox3D): number {
  const half = (extent.max.y - extent.min.y) / 2;
  return half >= 1 ? Math.round(half * 10) / 10 : Math.max(0.001, Math.round(half * 1000) / 1000);
}
