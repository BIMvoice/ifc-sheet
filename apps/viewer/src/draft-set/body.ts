/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The building's own extents as the loaded model gives them: the main body
 * of its elements (`mainBodyFrame`), so a stray element far away sizes neither
 * the draft set nor an elevation's plane.
 */

import type { MeshData } from '@ifc-lite/geometry';
import { federationFrameInfo, totalYupOffset } from '@ifc-lite/geometry/world-frame';
import { useViewerStore } from '@/store';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import type { ElevationDirection, ElevationProjectView } from '@/project/types';
import type { AxisBounds } from '@/lib/section/section-distance';
import { buildingExtent } from '@/project/model-rooms';
import { useProjectStore } from '@/project/project-store';
import { elevationDefaults, mainBodyFrame, type ModelExtent } from '@bimvoice/ifcsheet';
import { drawingRotationOf } from '@/project/building-rotation';
import type { ProjectLevel } from '@/project/types';

/**
 * Where the render frame's origin is in the file's own coordinates, Y-up metres: the offsets the geometry pass
 * subtracted (`CoordinateInfo.wasmRtcOffset`, `originShift`). The frame the loaded models are drawn in is the
 * federation's anchor, the same one the readouts reconstruct world points from.
 */
export function renderFrameOffset(): { x: number; y: number; z: number } {
  const viewer = useViewerStore.getState();
  return totalYupOffset(federationFrameInfo(viewer.models.values(), viewer.geometryResult));
}

/** The meshes of every model loaded, else of the legacy single model. */
export function modelMeshes(): MeshData[] {
  const viewer = useViewerStore.getState();
  return viewer.models.size > 0 ? Array.from(viewer.models.values()).flatMap((m) => m.geometryResult?.meshes ?? []) : (viewer.geometryResult?.meshes ?? []);
}

/**
 * The main building's box and how many elements lie apart from it (a survey
 * marker, a far outbuilding). `whole` is the box of everything, used when the
 * elements' own boxes cannot be read or do not agree with it. The engine's rule
 * (`mainBodyFrame`), so the command line sizes a model with no storeys alike.
 */
export function mainBodyExtent(whole: AxisBounds | null, meshes: readonly MeshData[] = modelMeshes(), offset = renderFrameOffset(), includeFar = false): { bounds: ModelExtent | null; leftOut: number } {
  const { extent, left } = mainBodyFrame(meshes, { whole, offset, rotation: drawingRotationOf(useViewerStore.getState().geometryResult), includeFar });
  return { bounds: extent, leftOut: left.length };
}

/**
 * The box the set is measured on: what the storeys contain, else the main
 * body of the model, else everything. One answer for the Wall's start and
 * for DRAFTSET.
 */
export function setExtent(levels: readonly ProjectLevel[], meshes: MeshData[] | null, whole: AxisBounds | null): { extent: AxisBounds | null; leftOut: number } {
  const includeFar = useProjectStore.getState().includeFarElements === true;
  const building = buildingExtent(levels, meshes, includeFar);
  if (building) return { extent: building, leftOut: 0 };
  const body = mainBodyExtent(whole, meshes ?? modelMeshes(), renderFrameOffset(), includeFar);
  return { extent: body.bounds, leftOut: body.leftOut };
}

/**
 * Where a new elevation's plane stands and how far it sees: just inside the facade of the building, not of the model
 * box, and square to the building when it is turned (`elevationDefaults`, as the starting set places its four). An
 * elevation added by hand faces the building as the set's do, not the world's axes.
 */
export function bodyElevationDefaults(direction: ElevationDirection): Pick<ElevationProjectView, 'planeOffset' | 'plane' | 'viewDepth'> {
  const viewer = useViewerStore.getState();
  const { extent } = setExtent(useProjectStore.getState().levels, modelMeshes(), mergedSectionBounds(viewer.models, viewer.geometryResult));
  return extent ? elevationDefaults(direction, extent) : {};
}
