/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The corners of a model's meshes as one elevation or section sees them: drawing x, y and view depth. An elevation asks what lies in
 * front of its doors, then what lies in front of its windows and symbols (`occluders`, twice, with different boxes), and each time
 * every corner of every mesh was projected, through a point object, a `worldToDrawing` and a `signedDepth` a corner, into three new
 * arrays a mesh: about 0.5 s of the two elevations of a large model's set. Here the corners go into arrays that are reused from mesh
 * to mesh, by the same arithmetic written out once for the plane, and the box of a mesh in the view is kept, so the second question
 * leaves out a mesh that reaches none of its boxes without projecting it again.
 *
 * The numbers are the ones `worldToDrawing` and `-signedDepth` give, to the last bit (`mesh-view.test.ts` holds them to it).
 *
 * A `MeshView` is for one question after another about the same meshes, inside one synchronous call: it is not kept between calls.
 * A kept box is used again only for the same mesh object with the same `positions` and `origin` arrays; positions written over in
 * place are not seen, which is why no caller keeps a view past its own call.
 */

import { looksUp, type SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { turnOf, worldToDrawing } from './world-frame.js';

/** The box of a mesh's corners in the view, and what it was measured from. */
export interface MeshViewBox {
  x0: number; y0: number; x1: number; y1: number;
  /** The whole corners the mesh has: an index at or past it names no corner. */
  count: number;
  positions: MeshData['positions'];
  origin: MeshData['origin'];
}

export class MeshView {
  readonly plane: SectionPlaneConfig;
  /** The drawing x, y and view depth of the corners of the mesh last given to `project`. Longer than the mesh: read only below its `count`. */
  px = new Float64Array(1024);
  py = new Float64Array(1024);
  pd = new Float64Array(1024);
  private readonly boxes = new Map<MeshData, MeshViewBox>();
  /** The plane's normal and offset as `signedDepth` reads them, and whether it looks up. */
  private readonly nx: number;
  private readonly ny: number;
  private readonly nz: number;
  private readonly offset: number;
  private readonly up: boolean;
  /** Whether the view is seen from the other side: taken with the rest of the plane, so a call reads one plane throughout. */
  private readonly flipped: boolean;
  /** A cardinal, unturned plane: x and y are two of the corner's own coordinates (`worldToDrawing`'s last lines). */
  private readonly cardinal: boolean;
  private readonly iu: 0 | 1 | 2;
  private readonly iv: 0 | 1 | 2;

  constructor(plane: SectionPlaneConfig) {
    this.plane = plane;
    const custom = plane.customPlane;
    this.nx = custom ? custom.normal.x : plane.axis === 'x' ? 1 : 0;
    this.ny = custom ? custom.normal.y : plane.axis === 'y' ? 1 : 0;
    this.nz = custom ? custom.normal.z : plane.axis === 'z' ? 1 : 0;
    this.offset = custom ? custom.distance : plane.position;
    this.up = looksUp(plane);
    this.flipped = plane.flipped;
    this.cardinal = !custom && turnOf(plane) === 0;
    // The in-plane axes of a cardinal plane: x sees (z, y), y sees (x, z), z sees (x, y).
    this.iu = plane.axis === 'x' ? 2 : 0;
    this.iv = plane.axis === 'y' ? 2 : 1;
  }

  /** The box `project` measured for `mesh` before, if its positions and origin are still the same arrays. */
  boxOf(mesh: MeshData): MeshViewBox | undefined {
    const box = this.boxes.get(mesh);
    return box && box.positions === mesh.positions && box.origin === mesh.origin ? box : undefined;
  }

  /** Puts the corners of `mesh` (which has positions) into `px`, `py`, `pd` and gives their box in the view. */
  project(mesh: MeshData): MeshViewBox {
    const { positions, origin } = mesh;
    const ox = origin?.[0] ?? 0, oy = origin?.[1] ?? 0, oz = origin?.[2] ?? 0;
    // As it always was counted: a last corner with a coordinate missing still widens the box (to no number), and is no corner of a triangle.
    const n = positions.length / 3;
    if (this.px.length < n) {
      const size = Math.max(Math.ceil(n), this.px.length * 2);
      this.px = new Float64Array(size); this.py = new Float64Array(size); this.pd = new Float64Array(size);
    }
    const { px, py, pd, plane, nx, ny, nz, offset, up, cardinal, iu, iv, flipped } = this;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const wx = positions[i * 3] + ox, wy = positions[i * 3 + 1] + oy, wz = positions[i * 3 + 2] + oz;
      let x: number, y: number;
      if (cardinal) {
        const u = iu === 0 ? wx : wz;
        x = flipped ? -u : u;
        y = iv === 1 ? wy : wz;
      } else {
        const p = worldToDrawing(plane, { x: wx, y: wy, z: wz });
        x = p.x; y = p.y;
      }
      // `-signedDepth`: the same products in the same order.
      const raw = wx * nx + wy * ny + wz * nz - offset;
      px[i] = x; py[i] = y; pd[i] = -(up ? -raw : raw);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const box: MeshViewBox = { x0, y0, x1, y1, count: Math.floor(n), positions, origin };
    this.boxes.set(mesh, box);
    return box;
  }
}
