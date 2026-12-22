/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a plan's door and window symbols read from a mesh's vertices, read once (`opening-symbols.ts`, `opening-hosts.ts`,
 * `opening-in-wall.ts`). Every plan of a set asked each mesh of the model for its height range again, and every door and window
 * projected its whole host wall onto the plan again: a wall with fifty windows, or a curtain wall's hundreds of parts with
 * each of its doors, was projected fifty times. On a large model's 28-sheet set that was most of the 2.2 s the plan symbols took.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { drawingProjector } from './drawing-frame.js';

interface YRange { positions: MeshData['positions']; length: number; min: number; max: number }

const yRanges = new WeakMap<MeshData, YRange>();

/**
 * The least and greatest y of `mesh`'s whole vertices in its own frame (its origin not added): Infinity and -Infinity for a
 * mesh with none. Held for the mesh while it keeps its positions array at its length (a mesh's positions are replaced, not
 * rewritten), so the same mesh gives the same object.
 *
 * Adding the origin's y after taking the least is the same number as taking the least of the sums: rounding a sum never
 * turns two numbers' order round.
 */
export function meshYRange(mesh: MeshData): { readonly min: number; readonly max: number } {
  const p = mesh.positions;
  const held = yRanges.get(mesh);
  if (held && held.positions === p && held.length === p.length) return held;
  let min = Infinity, max = -Infinity;
  for (let i = 0; i + 2 < p.length; i += 3) {
    min = Math.min(min, p[i + 1]);
    max = Math.max(max, p[i + 1]);
  }
  const made = { positions: p, length: p.length, min, max };
  yRanges.set(mesh, made);
  return made;
}

/** A mesh's whole vertices on a plan's drawing, (x0, y0, x1, y1, ...) in the order of its positions. */
export type PlanPoints = (mesh: MeshData) => Float64Array;

/**
 * The vertices of meshes on the drawing of `plane` (`drawingProjector`), each mesh projected the first time it is asked for
 * and held by the reader: one reader serves one plan's symbols and goes with them, so nothing outlives the meshes it read.
 */
export function planPoints(plane: SectionPlaneConfig): PlanPoints {
  const project = drawingProjector(plane);
  const held = new Map<MeshData, Float64Array>();
  return (mesh) => {
    let xy = held.get(mesh);
    if (xy) return xy;
    const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
    const p = mesh.positions;
    xy = new Float64Array(2 * Math.floor(p.length / 3));
    let k = 0;
    for (let i = 0; i + 2 < p.length; i += 3) {
      const q = project(ox + p[i], oy + p[i + 1], oz + p[i + 2]);
      xy[k++] = q.x;
      xy[k++] = q.y;
    }
    held.set(mesh, xy);
    return xy;
  };
}
