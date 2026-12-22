/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a level mark reads: a height relative to the project's ±0.00, on a plan as on a section or elevation. A model that keeps its
 * altitude in its placement (a site placed at 450 m, its ground storey at Elevation 0) has its floors at model heights far from 0
 * (`floorZ`, `levelHeightAt`), and a plan's mark printed the storey's Elevation (±0.00) where a section's printed the model height
 * (+450.00) for the same floor. The datum is the ground storey's floor less its stated Elevation (`projectDatum`), and every mark is
 * the model height less it: the app's level marks (`levelAt`, `levelResolverFor`), the engine's LEVELALL, the names a mark prints
 * (`storeyNameOf`) and the floors a detail measures from, and so the PDF and the DXF. Contour labels on a site plan are not level
 * marks: they stay model heights (`withModelContours`).
 */

import type { RenderFrameInfo } from '@ifc-lite/geometry/world-frame';
import type { ProjectLevel } from './document.js';
import type { Pt } from './draft-types.js';
import { levelHeightAt } from './model-height.js';
import { levelFloorY, levelFloorZ } from './view-defaults.js';
import type { DrawingPlane } from './world-frame.js';

/** What the datum and a mark read of a level. */
export type DatumLevel = Pick<ProjectLevel, 'elevation' | 'floorY' | 'floorZ'>;

/** Closer than this (metres) two figures are one: float noise, not a height. */
const SAME = 1e-9;
/**
 * A micrometre: a floor this close to its storey's Elevation reads the Elevation itself, figure for figure, and a datum this close to
 * 0 is 0, so a model whose ground floor stands at its Elevation reads every height as it is, bit for bit. Three orders below the
 * millimetre a figure is written to, and far above the float noise of a placement chain (a double's step is about 1e-9 m even at
 * 5,000 km); a real offset of the ground floor from its Elevation, a slab's build-up, is centimetres.
 */
const SAME_FIGURE = 1e-6;

/**
 * The ground storey of `levels`, the one a draughtsman calls ground: its stated Elevation nearest 0; of two as near, the lower
 * Elevation (a floor at -0.15 before one at +0.15), then the lower floor (`levelFloorY`: of two buildings' ground floors at one
 * Elevation, the lower building's). Null when there are no levels. The facade's ground line stands at its floor (`groundLevelY`) and
 * the marks read from it (`projectDatum`).
 */
export function groundLevelOf<L extends Pick<ProjectLevel, 'elevation' | 'floorY'>>(levels: readonly L[]): L | null {
  let best: L | null = null;
  for (const l of levels) {
    if (!best) { best = l; continue; }
    const nearer = Math.abs(l.elevation) - Math.abs(best.elevation);
    const lower = l.elevation - best.elevation;
    if (nearer < -SAME || (Math.abs(nearer) <= SAME && (lower < -SAME || (Math.abs(lower) <= SAME && levelFloorY(l) < levelFloorY(best) - SAME)))) best = l;
  }
  return best;
}

/**
 * The project's ±0.00 as a height of the model, metres: the floor of the ground storey (`groundLevelOf`) less its stated Elevation,
 * the height the storeys' Elevations are stated from. Read from the levels whose floor is known as a model height (`floorZ`); null
 * when none is (levels made in this session, or before the geometry was in), and a mark then reads the height as it is. 0 when the
 * ground floor stands at its Elevation to a micrometre (`SAME_FIGURE`).
 */
export function projectDatum(levels: readonly DatumLevel[]): number | null {
  const ground = groundLevelOf(levels.filter((l) => l.floorZ !== undefined));
  if (!ground || ground.floorZ === undefined) return null;
  const datum = ground.floorZ - ground.elevation;
  return Math.abs(datum) <= SAME_FIGURE ? 0 : datum;
}

/**
 * `level`'s floor above the datum `datum` (`projectDatum` of the levels it is one of). Its Elevation when the floor agrees with it;
 * a level whose floor is not known as a model height stands on ±0.00 and reads its Elevation too. With no datum, the floor as it is
 * (`levelFloorZ`).
 */
export function floorAboveDatum(level: DatumLevel, datum: number | null): number {
  if (datum === null) return levelFloorZ(level);
  if (level.floorZ === undefined) return level.elevation;
  const height = level.floorZ - datum;
  return Math.abs(height - level.elevation) <= SAME_FIGURE ? level.elevation : height;
}

/** What a level mark at `level`'s floor reads, on a plan as on a section: its floor above the project's ±0.00 (`projectDatum` of `levels`). */
export function levelMarkFloor(level: DatumLevel, levels: readonly DatumLevel[]): number {
  return floorAboveDatum(level, projectDatum(levels));
}

/**
 * What a level mark at the drawing point `p` of a section or elevation reads: the model height there (`levelHeightAt`, through the
 * frame the drawing's meshes are in) less the project's ±0.00 (`projectDatum` of `levels`). A project whose datum is 0, or that has
 * none, keeps the model height bit for bit.
 */
export function levelMarkAt(plane: DrawingPlane, p: Pt, frame: RenderFrameInfo | null | undefined, levels: readonly DatumLevel[]): number {
  const height = levelHeightAt(plane, p, frame);
  const datum = projectDatum(levels);
  return datum === null || datum === 0 ? height : height - datum;
}
