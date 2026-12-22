/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which doors an elevation shows as doors. The drawing keeps a door's line when only a sliver of it is seen (the head of an inner door
 * through a window, the edge of one behind a wall's reveal), and every such door got opening lines drawn over the facade. A door is shown
 * when most of its face is: the share of its projected outline that nothing nearer covers, glass included (a door seen through a window
 * is behind it).
 */

import { signedDepth, type SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import type { DraftShape } from './draft-types.js';
import { worldToDrawing } from './drawing-frame.js';
import type { MeshView } from './mesh-view.js';
import { areaOf, hull, occluders, visiblePanes } from './pane-regions.js';

/** The share of a door's face an elevation must show for the door to count as on the facade. */
export const DOOR_SHOWN_SHARE = 0.5;

interface DoorFace { id: number; ring: { x: number; y: number }[]; depth: number }

/**
 * The ids of the doors (`doors`: each one's world points) that `plane` shows at least `DOOR_SHOWN_SHARE` of, among `meshes`.
 * `view` is the caller's measure of the meshes in this plane (`mesh-view.ts`), when it goes on to ask about them again.
 */
export function doorsShown(
  meshes: readonly MeshData[], plane: SectionPlaneConfig, doors: ReadonlyMap<number, readonly number[]>, shown: (mesh: MeshData) => boolean, view?: MeshView,
): Set<number> {
  const faces: DoorFace[] = [];
  const out = new Set<number>();
  for (const [id, world] of doors) {
    if (!world || world.length < 9) { out.add(id); continue; } // no usable geometry: nothing to judge, so the door stays shown
    const pts: { x: number; y: number }[] = [];
    let depth = Infinity;
    for (let i = 0; i + 2 < world.length; i += 3) {
      const w = { x: world[i], y: world[i + 1], z: world[i + 2] };
      pts.push(worldToDrawing(plane, w));
      depth = Math.min(depth, -signedDepth(w, plane));
    }
    const ring = hull(pts);
    if (ring.length >= 3) faces.push({ id, ring, depth }); else out.add(id);
  }
  if (faces.length === 0) return out;
  const boxes = faces.map((f) => {
    const xs = f.ring.map((p) => p.x), ys = f.ring.map((p) => p.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });
  const occ = occluders(meshes, plane, boxes, shown, true, view);
  for (const f of faces) {
    const whole = Math.abs(areaOf(f.ring));
    if (whole <= 0) continue;
    const shape: DraftShape = { type: 'polyline', pts: f.ring, closed: true };
    const seen = visiblePanes([shape], f.depth, f.id, occ).reduce((n, s) => n + (s.type === 'polyline' ? Math.abs(areaOf(s.pts)) : 0), 0);
    if (seen / whole >= DOOR_SHOWN_SHARE) out.add(f.id);
  }
  return out;
}
