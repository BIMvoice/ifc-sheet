/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { MeshData } from '@ifc-lite/geometry';
import type { EntityKey } from './types.js';
import { makeEntityKey } from './types.js';
import { planeEpsilonOf } from './plane-side.js';

/**
 * What one pass over each mesh's positions tells the cut before a triangle is visited (`prepareCuts`), indexed like the
 * meshes: the plane tolerance of its element, and the least and greatest LOCAL coordinate along a cardinal plane's axis.
 */
export interface PreparedCuts {
  /** The plane tolerance of the mesh's element: the largest of its meshes' (`meshPlaneEpsilon`), so the layers of a wall agree (#749). */
  readonly epsilons: Float64Array;
  /** Least local coordinate along the plane's axis; NaN coordinates are passed over. Unused for a custom plane. */
  readonly lo: Float64Array;
  /** Greatest local coordinate along the plane's axis; NaN coordinates are passed over. Unused for a custom plane. */
  readonly hi: Float64Array;
  /** 1 when every position of the mesh is finite. */
  readonly finite: Uint8Array;
}

/**
 * One pass over every mesh's positions: its element's plane tolerance (as `meshPlaneEpsilon`, the largest over the
 * element's meshes) and, for a cardinal plane (`axisIndex` 0, 1 or 2), its extent along that axis. A whole model is cut
 * for every view, and most of its meshes lie wholly on one side of the plane: the extent lets `SectionCutter.cutPrepared` pass them by
 * without visiting a triangle.
 */
export function prepareCuts(meshes: readonly MeshData[], axisIndex: number): PreparedCuts {
  const n = meshes.length;
  const lo = new Float64Array(n);
  const hi = new Float64Array(n);
  const finite = new Uint8Array(n);
  const elementEps = new Map<EntityKey, number>();
  for (let m = 0; m < n; m++) {
    const positions = meshes[m].positions;
    let max = 0;
    let least = Infinity;
    let most = -Infinity;
    let allFinite = true;
    for (let i = 0; i < positions.length; i++) {
      const a = Math.abs(positions[i]);
      if (a > max) max = a;
      if (!(a < Infinity)) allFinite = false;
    }
    if (axisIndex >= 0) {
      for (let i = axisIndex; i < positions.length; i += 3) {
        const p = positions[i];
        if (p < least) least = p;
        if (p > most) most = p;
      }
    }
    lo[m] = least;
    hi[m] = most;
    finite[m] = allFinite ? 1 : 0;
    const key = makeEntityKey(meshes[m].modelIndex ?? 0, meshes[m].expressId);
    const eps = planeEpsilonOf(max);
    if (eps > (elementEps.get(key) ?? 0)) elementEps.set(key, eps);
  }
  const epsilons = new Float64Array(n);
  for (let m = 0; m < n; m++) {
    epsilons[m] = elementEps.get(makeEntityKey(meshes[m].modelIndex ?? 0, meshes[m].expressId)) as number;
  }
  return { epsilons, lo, hi, finite };
}
