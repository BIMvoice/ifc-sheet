/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The building's main axis: the rotation about the vertical its plans, elevations and sections are drawn square to
 * (`plan-orientation.ts`, `square-elevation.ts`). The direction its walls run when they have one: a file that turns the
 * building in its geometry and leaves the placements square (a sample model: every wall at about 58.5 degrees, so -31.5
 * off the world's axes), and a file whose IfcSite is turned while its building is turned back against it, or whose
 * elements carry world coordinates under a turned site, so the walls stand square to the world. The IfcSite's placement
 * rotation (`coordinateInfo.buildingRotation`, read by `rotation_angle_about_z`, the site's placement alone) is the
 * fallback when the walls give none or too few of them say otherwise (`AXIS_OVERRULE_MIN_M2`), and the value kept, to its
 * last digit, when the walls run its way.
 *
 * The walls' direction is a histogram of the vertical faces of the wall meshes, weighted by area (a wall's length times
 * its height) and folded to a quarter turn, since a wall and the wall square to it say the same. The heaviest half-degree
 * window wins when it holds at least `AXIS_SHARE_MIN` of the wall area; a model whose walls run every way has no axis.
 * The one reader for the engine (`openModel`) and the app (`project/building-rotation.ts`).
 */

import { inElementOrder } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { squareTurn } from './plan-orientation.js';

/** The mesh classes (`MeshData.ifcType`) whose faces say which way the building runs. */
export const AXIS_WALL_TYPES: ReadonlySet<string> = new Set(['IfcWall', 'IfcWallStandardCase', 'IfcWallElementedCase']);
/** The share of the walls' vertical face area the winning direction must hold, within `AXIS_WINDOW_DEG` of it. */
export const AXIS_SHARE_MIN = 0.5;
/** Half the width of the window the winning direction is counted and averaged in, degrees. */
export const AXIS_WINDOW_DEG = 1.5;
/**
 * The least vertical face area, m², the walls must hold on their winning direction to overrule a site that states a
 * rotation off the world's axes (`buildingRotationOf`). It is what the walls round one small room put there: 3 x 3 m,
 * 2.5 m high, each wall counted on both its faces (2 x 12 m x 2.5 m = 60). A lone wall of a few metres holds far less
 * (4 m long and 3 m high: about 25), so a turned site whose facades are curtain walls, not counted, and whose one
 * IfcWall stands askew keeps its rotation; the building of a real file holds many times more.
 */
export const AXIS_OVERRULE_MIN_M2 = 60;
/** A face whose normal is steeper than this (|sin| of its tilt from horizontal) is not a wall's side. */
const VERTICAL_TOLERANCE = 0.1;
const BIN_DEG = 0.5;
const BINS = Math.round(90 / BIN_DEG);
const DEG = Math.PI / 180;

/**
 * The direction the walls among `meshes` run, radians in [0, pi/2), counter-clockwise seen from above in the IFC
 * project's XY plane (the frame `coordinateInfo.buildingRotation` is in: the viewer's X is IFC X, its Z is IFC -Y).
 * `null` when there are no wall faces or no direction holds `AXIS_SHARE_MIN` of them.
 */
export function wallAxisRotation(meshes: readonly MeshData[]): number | null {
  return wallAxis(meshes)?.rotation ?? null;
}

/** The walls' direction (`wallAxisRotation`) and the face area, m², held within `AXIS_WINDOW_DEG` of it: how much wall says so. */
function wallAxis(meshes: readonly MeshData[]): { rotation: number; held: number } | null {
  const angles: number[] = [];
  const weights: number[] = [];
  const bins = new Float64Array(BINS);
  let total = 0;
  // The walls by element (`inElementOrder`), not as the meshes came: the areas are added up, and a sum of the same numbers in
  // another order ends in other last digits. The app's meshes come from its geometry workers in the order they finish, so one
  // model gave a rotation that differed in its last digit from one load to the next, and with it every point of a plan drawn square.
  const walls = inElementOrder(meshes.filter((mesh) => mesh.ifcType && AXIS_WALL_TYPES.has(mesh.ifcType)));
  for (const mesh of walls) {
    const p = mesh.positions, ix = mesh.indices;
    for (let t = 0; t + 2 < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const twice = Math.hypot(nx, ny, nz);
      if (!(twice > 1e-12) || Math.abs(ny) / twice > VERTICAL_TOLERANCE) continue;
      // The face's horizontal normal in IFC XY (x, -z), folded to [0, 90) degrees.
      const deg = ((((Math.atan2(-nz, nx) / DEG) % 90) + 90) % 90);
      const area = twice / 2;
      angles.push(deg);
      weights.push(area);
      bins[Math.floor(deg / BIN_DEG) % BINS] += area;
      total += area;
    }
  }
  if (!(total > 0)) return null;
  // The heaviest window of bins, wrapping round the quarter turn (89.9 and 0.1 degrees are one direction).
  const half = Math.round(AXIS_WINDOW_DEG / BIN_DEG);
  let best = 0, bestAt = 0;
  for (let i = 0; i < BINS; i++) {
    let sum = 0;
    for (let k = -half; k <= half; k++) sum += bins[(i + k + BINS) % BINS];
    if (sum > best) { best = sum; bestAt = i; }
  }
  const centre = (bestAt + 0.5) * BIN_DEG;
  // The weighted mean of the faces in the window, on the circle of a quarter turn (four times the angle).
  let sx = 0, sy = 0, held = 0;
  for (let i = 0; i < angles.length; i++) {
    const off = ((angles[i] - centre + 135) % 90 + 90) % 90 - 45;
    if (Math.abs(off) > AXIS_WINDOW_DEG + BIN_DEG) continue;
    sx += weights[i] * Math.cos(4 * angles[i] * DEG);
    sy += weights[i] * Math.sin(4 * angles[i] * DEG);
    held += weights[i];
  }
  if (held / total < AXIS_SHARE_MIN || !(Math.hypot(sx, sy) > 0)) return null;
  const mean = Math.atan2(sy, sx) / 4;
  return { rotation: ((mean % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2), held };
}

/**
 * The rotation the building is drawn square to, and the 3D view turns its cardinal cuts and preset views by:
 * - `stated` (the site's placement rotation) when the walls give no direction (no meshes yet, no walls, walls every way),
 *   or run its way within `SQUARE_TOLERANCE_RAD` of a quarter turn (`squareTurn` of the difference): a building whose
 *   walls turn with its site draws, and turns in 3D, exactly as before;
 * - `stated` too when it turns the building off the world's axes and the walls that say otherwise hold less than
 *   `AXIS_OVERRULE_MIN_M2` (thin evidence does not overrule a site);
 * - else the walls' direction as the quarter turn nearest the world's axes (`squareTurn`, 0 for walls square to the
 *   world): a site turned 30 degrees over a building turned back -30 draws its walls square, not on the diagonal, and a
 *   site that states no rotation follows any direction its walls have.
 */
export function buildingRotationOf(stated: number | null | undefined, meshes: readonly MeshData[] | null | undefined): number | undefined {
  const given = typeof stated === 'number' && Number.isFinite(stated) ? stated : undefined;
  const walls = meshes?.length ? wallAxis(meshes) : null;
  if (walls === null) return given;
  if (given !== undefined && squareTurn(walls.rotation - given) === 0) return given;
  if (given !== undefined && squareTurn(given) !== 0 && walls.held < AXIS_OVERRULE_MIN_M2) return given;
  return squareTurn(walls.rotation);
}
