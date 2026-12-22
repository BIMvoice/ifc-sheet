/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rotation the app draws a building square to (`buildingRotationOf` in the engine): the way the walls run when they
 * have a direction, else the site's placement rotation. Every reader of a plan's turn takes it from here, so a plan, its
 * drafts, its 3D cut and the switch between building and true north agree; the engine's `openModel` reads the same.
 * Measured once per mesh list (the walls' histogram walks every wall triangle) and again when the list grows.
 */

import type { GeometryResult } from '@ifc-lite/geometry';
import { buildingRotationOf } from '@bimvoice/ifcsheet';
import { currentDrawingRuntime } from '@/lib/drawing/drawing-runtime';

interface Measured {
  count: number;
  stated: number | undefined;
  rotation: number | undefined;
}

const measured = new WeakMap<object, Measured>();

/** The rotation `geometry`'s building is drawn square to; the stated one while it has no meshes. */
export function drawingRotationOf(geometry: Pick<GeometryResult, 'meshes' | 'coordinateInfo'> | null | undefined): number | undefined {
  const stated = geometry?.coordinateInfo?.buildingRotation;
  const meshes = geometry?.meshes;
  if (!meshes?.length) return stated;
  const known = measured.get(meshes);
  if (known && known.count === meshes.length && known.stated === stated) return known.rotation;
  const rotation = buildingRotationOf(stated, meshes);
  measured.set(meshes, { count: meshes.length, stated, rotation });
  return rotation;
}

/** The rotation the loaded building is drawn square to (`drawingRotationOf` of the drawing runtime's geometry). */
export function currentDrawingRotation(): number | undefined {
  return drawingRotationOf(currentDrawingRuntime().geometryResult);
}
