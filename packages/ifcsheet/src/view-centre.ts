/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { ModelExtent } from './drawing-set.js';
import type { ProjectView, SectionProjectPlane } from './document.js';
import { sectionEarthDrop } from './ground-frame.js';
import { viewTurn } from './plan-orientation.js';
import { CUT_AXIS, customPlaneCenter } from './section-plane.js';
import { drawingToWorld, worldToDrawing, type DrawingPlane, type Vec3 } from './world-frame.js';

/**
 * The drawing point (metres) a view's viewport is centred on, so that its
 * drawing lines up with the room the layout reserved for it (`viewExtent`, the
 * box the sheet clips to): the centre of the model's extent in the view's own
 * drawing coordinates. A plan is drawn from what its level cuts, so its own
 * bounds are those of one storey, or include a far element the framing left
 * out; centred on those, it lands beside its box and the box clips it. Every
 * plan centred on the extent also lies over the others. A section is centred
 * the same way on the box `viewExtent` frames it in, so two sections of
 * different heights side by side share their ground line (2026-12-17 reprint:
 * FZK's A-A, which shows the ridge, sat 8.2 mm lower than B-B, centred each on
 * its own drawing). `null` for the views that stay centred on their drawing:
 * elevations and details.
 */
export function viewCentre(view: Pick<ProjectView, 'kind'> & { detail?: unknown; orientation?: unknown; site?: unknown; plane?: unknown }, extent: ModelExtent): { x: number; y: number } | null {
  if (view.kind === 'section' && !view.detail && isSectionPlane(view.plane)) return sectionCentre(view.plane, extent);
  // A plan's drawing is (x, z) of the viewer frame (`getProjectionAxes('y')`); a plan square to the building, its turned footprint's.
  if (view.kind !== 'plan' || view.detail) return null;
  const square = viewTurn(view, extent.square) ? extent.square : undefined;
  if (square) return { x: (square.min.x + square.max.x) / 2, y: (square.min.y + square.max.y) / 2 };
  return { x: (extent.min.x + extent.max.x) / 2, y: (extent.min.z + extent.max.z) / 2 };
}

const isSectionPlane = (plane: unknown): plane is SectionProjectPlane =>
  typeof plane === 'object' && plane !== null && 'axis' in plane && 'offset' in plane;

/**
 * The middle of the box a section is framed in (`viewExtent`), in its drawing's coordinates: across, the building with its
 * terrain, or a turned building's square footprint, or its extent; up, the building with its earth (`sectionEarthDrop`),
 * the same for every section of the model.
 */
function sectionCentre(plane: SectionProjectPlane, extent: ModelExtent): { x: number; y: number } {
  const g = extent.ground;
  const n = plane.custom?.normal;
  let middle: Vec3;
  if (g) {
    const top = Math.max(extent.max.y, g.topMax);
    middle = {
      x: (Math.min(extent.min.x, g.min.x) + Math.max(extent.max.x, g.max.x)) / 2,
      y: (top + extent.min.y - sectionEarthDrop(extent)) / 2,
      z: (Math.min(extent.min.z, g.min.z) + Math.max(extent.max.z, g.max.z)) / 2,
    };
  } else {
    const y = (extent.min.y + extent.max.y) / 2;
    const sq = n ? extent.square : undefined;
    // The square footprint's middle, turned back to the world (`drawingToWorld` of the turned plan it is measured in).
    const across = sq
      ? drawingToWorld({ axis: 'y', position: 0, flipped: false, turn: sq.turn }, { x: (sq.min.x + sq.max.x) / 2, y: (sq.min.y + sq.max.y) / 2 })
      : { x: (extent.min.x + extent.max.x) / 2, z: (extent.min.z + extent.max.z) / 2 };
    middle = { x: across.x, y, z: across.z };
  }
  return worldToDrawing(drawingPlaneOf(plane), middle);
}

/** The frame a section's drawing is made in (`storedPlane` in `view-drawings.ts`): its custom plane anchored at `customPlaneCenter`, else the cardinal axis. */
function drawingPlaneOf(plane: SectionProjectPlane): DrawingPlane {
  const base: DrawingPlane = { axis: CUT_AXIS[plane.axis], position: plane.offset, flipped: plane.flipped };
  const c = plane.custom;
  if (!c) return base;
  const [ox, oy, oz] = customPlaneCenter(c);
  const v = (t: readonly number[]) => ({ x: t[0], y: t[1], z: t[2] });
  return { ...base, customPlane: { normal: v(c.normal), distance: c.distance, origin: { x: ox, y: oy, z: oz }, tangent: v(c.tangent), bitangent: v(c.bitangent) } };
}
