/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The cut faces of a view's drawing as a hatch reads them (#985, #988): each with its element's GlobalId and its IfcMaterial, read
 * from the loaded models. Once per drawing: a new drawing (a reload, a changed view) is read again. The engine's `cutFacesOf` does
 * the rest, as the command line does.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { cutFacesOf, type CutFace } from '@bimvoice/ifcsheet/hatch';
import { cutMaterialName } from '@/project/material-resolver';
import { renderIdGlobalId } from '@/project/element-guid';

const cache = new WeakMap<Drawing2D, CutFace[]>();

export function cutFacesOfDrawing(drawing: Drawing2D | null): CutFace[] {
  if (!drawing) return [];
  const hit = cache.get(drawing);
  if (hit) return hit;
  const faces = cutFacesOf(drawing.cutPolygons, renderIdGlobalId, cutMaterialName);
  cache.set(drawing, faces);
  return faces;
}
