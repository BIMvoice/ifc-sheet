/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A terrain on a site plan as contours (#182) over the loaded geometry. The rule (marching triangles, which plans take
 * them, the pens) is the engine's (`withContours`, `contours.ts`), the one the headless sheets call; this module decides
 * which loaded meshes are terrain: a LandXML model's surfaces (they carry no class of their own, the model's source says
 * what they are) and any IfcGeographicElement.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { GeometryResult, MeshData } from '@ifc-lite/geometry';
import { layoutContourLabels, withModelContours } from '@bimvoice/ifcsheet';
import { geometryOfView } from './view-element-filter';
import { terrainTester } from './terrain-elements';
import { inModelOrder } from '@/lib/drawing/generation/model-order';
import type { SheetLocale } from '@bimvoice/ifcsheet/names';
import type { ProjectView } from './types';

/** What of a loaded model the terrain is read from: its source semantics (present for LandXML) and its meshes. */
export interface TerrainSource { landXmlDocument?: object; geometryResult: Pick<GeometryResult, 'meshes'> | null }

/** The loaded meshes that are terrain: every mesh of a LandXML model, and the geographic elements of the rest. */
export function terrainMeshes(models: ReadonlyMap<string, TerrainSource>, runtime: readonly MeshData[] | undefined): MeshData[] {
  const out = new Set<MeshData>();
  for (const model of models.values()) {
    if (model.landXmlDocument) for (const mesh of model.geometryResult?.meshes ?? []) out.add(mesh);
  }
  const isTerrain = terrainTester();
  for (const mesh of runtime ?? []) if (isTerrain(mesh)) out.add(mesh);
  // In the model's order, as the meshes of the cut are: the workers deliver them in another order each load, and the contour lines come out in the order of the meshes they are cut from.
  return inModelOrder([...out]);
}

/** `drawing` with the terrain drawn as contours when `view` takes them (a site plan, or the plan of a model with no storeys); the same object otherwise. */
export function withViewContours<T extends Drawing2D>(
  drawing: T, view: ProjectView | undefined, models: ReadonlyMap<string, TerrainSource>, geometry: (Pick<GeometryResult, 'meshes'> & Partial<Pick<GeometryResult, 'coordinateInfo'>>) | null | undefined,
  /** The scale and number format the drawing is shown at: with them the contour lines are broken under their height labels (`layoutContourLabels`). */
  shown?: { scale: number; locale: SheetLocale },
): T {
  if (view?.kind !== 'plan') return drawing;
  // An IFC terrain follows the view's containers; a LandXML surface has none and is always drawn. The contours are at heights of the
  // model, the meshes' frame's shift added back, by the function the headless sheets call (`withModelContours`, `set-sheets.ts`).
  const out = withModelContours(drawing, view, terrainMeshes(models, geometryOfView(geometry, view?.graphics)?.meshes), geometry?.coordinateInfo);
  return shown && out !== drawing ? layoutContourLabels(out, shown.scale, shown.locale).drawing : out;
}
