/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A view's work plane in world units — the same `SectionPlaneConfig` the
 * drawing generator writes into `drawing.config.plane` — computed straight
 * from the view, so a view has a work plane (and drafting maps to 3D) even
 * before, or without, any generated drawing: an empty new project's floor
 * plan is a horizontal work plane at its level.
 *
 * Plans: horizontal at level + cut height. Sections: their stored world
 * offset or custom plane (anchored like the generator anchors it).
 * Elevations: just outside the model bounds (needs bounds); an interior
 * elevation, its stored plane like a section.
 */

import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { customPlaneCenter } from '@/store/slices/section-plane-center';
import { percentToWorld, sectionAxisRange, type AxisBounds } from '@/lib/section/section-distance';
import { levelFloorY, resolvePlanLevel } from './view-defaults';
import { sectionPlaneForView } from './view-plane';
import type { ProjectLevel, ProjectView, SectionProjectPlane } from './types';
import { planTurn, turnedPlane } from '@bimvoice/ifcsheet';
import { currentDrawingRotation } from './building-rotation';

/** The turn `view` is drawn at (`planTurn`) on the geometry the drawings are cut from: a plan square to the building turns by its site's rotation. */
export function currentPlanTurn(view: ProjectView): number {
  return planTurn(view, currentDrawingRotation());
}

const AXIS = { down: 'y', front: 'z', side: 'x' } as const;

/**
 * The plane drafting and modeling happen on: a floor plan's LEVEL (its
 * floor), not its cut plane — a slab drawn on a plan starts at the floor —
 * and a section / elevation's own plane. Drawing coordinates are the same
 * on both (only the plan plane's height differs).
 */
export function viewWorkPlane(view: ProjectView, drawingPlane: SectionPlaneConfig | null, levels: readonly ProjectLevel[]): SectionPlaneConfig | null {
  if (view.kind !== 'plan') return drawingPlane;
  const level = resolvePlanLevel(view, levels) ?? view.level;
  return turnedPlane({ axis: 'y', position: levelFloorY(level), flipped: false }, currentPlanTurn(view));
}

export function viewPlaneConfig(view: ProjectView, levels: readonly ProjectLevel[], bounds: AxisBounds | null): SectionPlaneConfig | null {
  switch (view.kind) {
    case 'plan': {
      const level = resolvePlanLevel(view, levels) ?? view.level;
      return turnedPlane({ axis: 'y', position: levelFloorY(level) + view.cutHeight, flipped: false, ...(view.reflected ? { reflected: true } : {}) }, currentPlanTurn(view));
    }
    case 'section':
      return storedPlaneConfig(view.plane);
    case 'elevation': {
      if (view.interior) return storedPlaneConfig(view.interior.plane);
      // An elevation square to a turned building looks along its own plane (`square-elevation.ts` in the engine).
      if (view.plane) return storedPlaneConfig(view.plane);
      const plane = sectionPlaneForView(view, bounds, levels);
      const range = plane ? sectionAxisRange(bounds, plane.axis) : null;
      if (!plane || !range) return null;
      return { axis: AXIS[plane.axis], position: percentToWorld(plane.position, range), flipped: plane.flipped };
    }
    default:
      return null;
  }
}

/** A plane stored in world metres (a section's, an interior elevation's), anchored like the generator anchors it. */
function storedPlaneConfig({ axis, offset, flipped, custom }: SectionProjectPlane): SectionPlaneConfig {
  const config: SectionPlaneConfig = { axis: AXIS[axis], position: offset, flipped };
  if (!custom) return config;
  const origin = customPlaneCenter(custom);
  return {
    ...config,
    customPlane: {
      normal: { x: custom.normal[0], y: custom.normal[1], z: custom.normal[2] },
      distance: custom.distance,
      origin: { x: origin[0], y: origin[1], z: origin[2] },
      tangent: { x: custom.tangent[0], y: custom.tangent[1], z: custom.tangent[2] },
      bitangent: { x: custom.bitangent[0], y: custom.bitangent[1], z: custom.bitangent[2] },
    },
  };
}
