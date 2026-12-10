/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where a project view puts the live section plane. Pure: given the merged
 * model bounds it returns the cardinal `{ axis, position %, flipped }` (or
 * custom plane) the existing Section / Drawing pipeline consumes, so every
 * view kind reaches the 2D drawing through the one contract
 * (`store/section-active.ts`) instead of a parallel path.
 *
 * Frame: the viewer is Y-up with `[x, z, -y]` from IFC, so viewer +Z is
 * IFC −Y (south) and +X is east. A cardinal cut keeps the half BELOW
 * `position` unless `flipped` (`projection-bands.ts` sign convention), i.e.
 * an unflipped cut is looked at from its + side.
 */

import { percentToWorld, sectionAxisRange, worldToPercent, type AxisBounds } from '@/lib/section/section-distance';
import type { SectionPlaneAxis } from '@/store/types';
import type { CustomSectionPlane } from '@/store/section-types';
import { levelFloorY, resolvePlanLevel } from './view-defaults';
import { ELEVATION_CLEARANCE_M } from './set-defaults';
import type { ElevationDirection, ProjectLevel, ProjectView, SectionProjectPlane } from './types';
import { planTurn } from '@bimvoice/ifcsheet';

export interface ViewSectionPlane {
  axis: SectionPlaneAxis;
  /** Percent of the merged bounds along `axis`: below 0 or past 100 for a plane outside them, never clamped onto them (#226). */
  position: number;
  flipped: boolean;
  /** Looks up from the plane but keeps the plan's x/y (a reflected ceiling plan); never with `flipped`. */
  reflected?: boolean;
  custom?: CustomSectionPlane;
  /** A plan square to the building: the turn its drawing is drawn at (`planTurn`, the engine's `DrawingPlane.turn`). */
  turn?: number;
}

const ELEVATION_PLANES: Record<ElevationDirection, { axis: SectionPlaneAxis; atMax: boolean; flipped: boolean }> = {
  // Viewer stands outside the named facade, looking at it.
  south: { axis: 'front', atMax: true, flipped: false },
  north: { axis: 'front', atMax: false, flipped: true },
  east: { axis: 'side', atMax: true, flipped: false },
  west: { axis: 'side', atMax: false, flipped: true },
};

// How far outside the model bounds an elevation's plane stands: one constant with the starting set's defaults.
export { ELEVATION_CLEARANCE_M };

function elevationPlane(direction: ElevationDirection, bounds: AxisBounds | null, planeOffset?: number): ViewSectionPlane {
  const { axis, atMax, flipped } = ELEVATION_PLANES[direction];
  const range = sectionAxisRange(bounds, axis);
  // `worldToPercent` is not clamped: an elevation's plane stands OUTSIDE the bounds, and every reader turns the percentage back to metres linearly.
  if (range && planeOffset !== undefined && Number.isFinite(planeOffset)) return { axis, position: worldToPercent(planeOffset, range), flipped };
  const clearance = range ? (ELEVATION_CLEARANCE_M / (range.max - range.min)) * 100 : 0.1;
  return { axis, position: atMax ? 100 + clearance : -clearance, flipped };
}

/**
 * The section plane a view opens on, or `null` when it has none (3D views)
 * or cannot resolve (a plan whose level is not loaded, no bounds yet).
 */
export function sectionPlaneForView(
  view: ProjectView,
  bounds: AxisBounds | null,
  levels: readonly ProjectLevel[],
  /** The rotation the building is drawn square to (`drawingRotationOf`: the site's, else the walls'): a plan drawn square to it turns by it (`planTurn`). */
  buildingRotation?: number,
): ViewSectionPlane | null {
  switch (view.kind) {
    case 'elevation':
      // An interior elevation is cut like a section, on its own plane.
      if (view.interior) return storedPlane(view.interior.plane, bounds);
      // An elevation square to a turned building is cut on its own plane, as a section is.
      return view.plane ? storedPlane(view.plane, bounds) : elevationPlane(view.direction, bounds, view.planeOffset);
    case 'plan': {
      const range = sectionAxisRange(bounds, 'down');
      const level = resolvePlanLevel(view, levels) ?? (levels.length === 0 ? view.level : undefined);
      if (!range || !level) return null;
      const at = worldToPercent(levelFloorY(level) + view.cutHeight, range);
      const turn = planTurn(view, buildingRotation);
      const plane: ViewSectionPlane = view.reflected ? { axis: 'down', position: at, flipped: false, reflected: true } : { axis: 'down', position: at, flipped: false };
      return turn ? { ...plane, turn } : plane;
    }
    case 'section':
      return storedPlane(view.plane, bounds);
    default:
      return null;
  }
}

/** A plane stored in world metres (a section's, an interior elevation's) against the live bounds. */
function storedPlane({ axis, offset, flipped, custom }: SectionProjectPlane, bounds: AxisBounds | null): ViewSectionPlane | null {
  const range = sectionAxisRange(bounds, axis);
  if (!range) return null;
  const plane: ViewSectionPlane = { axis, position: worldToPercent(offset, range), flipped };
  return custom ? { ...plane, custom } : plane;
}

/** Capture a live cardinal/custom section plane as a bounds-independent view plane. */
export function projectPlaneFromSection(
  plane: ViewSectionPlane,
  bounds: AxisBounds | null,
): SectionProjectPlane | null {
  const range = sectionAxisRange(bounds, plane.axis);
  if (!range) return null;
  const captured: SectionProjectPlane = { axis: plane.axis, offset: percentToWorld(plane.position, range), flipped: plane.flipped };
  return plane.custom ? { ...captured, custom: plane.custom } : captured;
}
