/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Facade elevations square to the building. A building that stands off the world's axes (`ModelExtent.square`: its
 * site's rotation, or the way its walls run, `building-axis.ts`) is drawn on plans turned square to it; its elevations
 * look straight at its facades the same way. Each is a custom plane, stored as a section's is (`ElevationProjectView.plane`),
 * `ELEVATION_CLEARANCE_M` outside the facade whose outward side is within 45 degrees of its compass point: the plan's
 * turn is under 45 degrees, so the facade drawn at the top of a turned plan faces north and is the North elevation.
 *
 * A building square to the world (no `square`) gets the elevations on the world's axes, exactly as before. The starting
 * set of the engine (`default-set.ts`) and of the app (`ensureElevations`) both make them here.
 */

import type { ElevationDirection, ElevationProjectView, SectionProjectPlane } from './document.js';
import { drawingToWorld, type DrawingPlane } from './drawing-frame.js';
import type { ModelExtent } from './drawing-set.js';
import type { SquareFrame } from './plan-orientation.js';
import { elevationDepth, elevationPlaneOffset, type Extent3 } from './set-defaults.js';
import type { Pt } from './draft-types.js';

/** The outward side of each facade in a plan's drawing (y runs down the sheet, so north is -y). */
const OUT: Record<ElevationDirection, Pt> = {
  north: { x: 0, y: -1 },
  south: { x: 0, y: 1 },
  east: { x: 1, y: 0 },
  west: { x: -1, y: 0 },
};

/** The box of `square` as an extent in its own turned frame (drawing y as z), for the defaults measured on an extent. */
function squareBox(square: SquareFrame): Extent3 {
  return { min: { x: square.min.x, y: 0, z: square.min.y }, max: { x: square.max.x, y: 0, z: square.max.y } };
}

/**
 * The plane of the `direction` elevation of a building squared by `square`: vertical, `ELEVATION_CLEARANCE_M` outside
 * the facade, its normal pointing out of it, the drawing's x to the viewer's right and its y the world's height (the
 * plane's anchor is at height 0, so a level reads at its own height, as on an elevation on the world's axes).
 */
export function squareElevationPlane(direction: ElevationDirection, square: SquareFrame): SectionProjectPlane {
  const plan: DrawingPlane = { axis: 'y', position: 0, flipped: false, turn: square.turn };
  const o = OUT[direction];
  const box = squareBox(square);
  const offset = elevationPlaneOffset(direction, box);
  const mid = { x: (square.min.x + square.max.x) / 2, y: (square.min.y + square.max.y) / 2 };
  const at = o.x !== 0 ? { x: offset, y: mid.y } : { x: mid.x, y: offset };
  const p = drawingToWorld(plan, at);
  const q = drawingToWorld(plan, { x: at.x + o.x, y: at.y + o.y });
  const len = Math.hypot(q.x - p.x, q.z - p.z);
  const n = { x: (q.x - p.x) / len, z: (q.z - p.z) / len };
  // Looking along -normal with world up, the drawing's x (screen right) is (-normal) x up.
  const distance = p.x * n.x + p.z * n.z;
  return {
    axis: 'front',
    offset: distance,
    flipped: false,
    custom: { normal: [n.x, 0, n.z], distance, pickedAt: [p.x, 0, p.z], tangent: [n.z, 0, -n.x], bitangent: [0, 1, 0] },
  };
}

/** Where a new `direction` elevation of a building of `extent` stands and how far it sees: square to the building when it is turned (`squareElevationPlane`), else on the world's axes. */
export function elevationDefaults(direction: ElevationDirection, extent: Extent3 & Pick<ModelExtent, 'square'>): Pick<ElevationProjectView, 'planeOffset' | 'plane' | 'viewDepth'> {
  const square = extent.square;
  if (square) return { plane: squareElevationPlane(direction, square), viewDepth: elevationDepth(direction, squareBox(square)) };
  return { planeOffset: elevationPlaneOffset(direction, extent), viewDepth: elevationDepth(direction, extent) };
}

/** How long the facade an elevation looks at is, metres: along the building's square frame for one square to it, else along the world axis it faces. */
export function facadeLength(view: Pick<ElevationProjectView, 'direction' | 'plane'>, extent: Extent3 & Pick<ModelExtent, 'square'>): number {
  const along = view.direction === 'north' || view.direction === 'south';
  const square = view.plane?.custom ? extent.square : undefined;
  if (square) return along ? square.max.x - square.min.x : square.max.y - square.min.y;
  return along ? extent.max.x - extent.min.x : extent.max.z - extent.min.z;
}
