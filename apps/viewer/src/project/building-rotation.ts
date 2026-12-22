/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rotation the app draws a building square to (`buildingRotationOf` in the engine): the way the walls run when they
 * have a direction and enough of them say so, else the site's placement rotation. Every reader of a plan's turn takes it
 * from here, so a plan, its drafts, its 3D cut and the switch between building and true north agree; the engine's
 * `openModel` reads the same. The 3D view turns its cardinal cuts and preset views by it too (`sceneRotation`), so an
 * elevation opened in 3D is cut where its drawing is and the front view faces a facade, not a corner.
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

/**
 * The rotation the 3D view turns its cardinal section planes (`RenderOptions.buildingRotation`) and its preset views
 * (`presetViewRotation`) by: the drawings' (`currentDrawingRotation`, on the drawing runtime's geometry: every visible
 * model, not only the classes the 3D view shows). `stated`, the 3D view's own site rotation, while that runtime holds no
 * meshes.
 */
export function sceneRotation(stated: number | undefined): number | undefined {
  const geometry = currentDrawingRuntime().geometryResult;
  return geometry?.meshes?.length ? drawingRotationOf(geometry) : stated;
}

/** The cut the renderer is handed (`RenderOptions.sectionPlane`), as far as `cutRotation` reads it. */
interface RenderedCut {
  axis: 'down' | 'front' | 'side';
  normal?: readonly number[];
  distance?: number;
}

/**
 * `sceneRotation` for a frame whose cut the renderer turns by it: a cardinal plane across X or Z (`render-section-plane.ts`
 * ignores the rotation for a horizontal cut and for a finite plane given by its normal and distance). Any other frame
 * passes `stated`, which the renderer does not read, so the walls are not measured on every frame of a model streaming in.
 */
function cutRotation(cut: RenderedCut | undefined, stated: number | undefined): number | undefined {
  if (!cut || cut.axis === 'down') return stated;
  const explicit = cut.normal !== undefined && cut.distance !== undefined && [cut.distance, cut.normal[0], cut.normal[1], cut.normal[2]].every(Number.isFinite);
  return explicit ? stated : sceneRotation(stated);
}

/** `clip` (`sectionRenderClip`) with the rotation `Renderer.render` turns its cut by (`cutRotation`; `stated` is the 3D view's site rotation). */
export function withCutRotation<C extends { sectionPlane?: RenderedCut }>(clip: C, stated: number | undefined): C & { buildingRotation: number | undefined } {
  return { ...clip, buildingRotation: cutRotation(clip.sectionPlane, stated) };
}
