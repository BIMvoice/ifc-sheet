/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Heights of the model from heights of its meshes. The meshes are not in the file's coordinates: the geometry pass moves a model far
 * from the origin by an RTC offset (the median of its sampled placements, Z included, `rtc_offset_from_translations`), and
 * `CoordinateHandler` may move it by an origin shift, so a mesh's height is `renderY = ifcZ - originShift.y - rtc.z`. A cut is made at a
 * height of the meshes; a printed number (a contour's label, a level mark less the project's ±0.00, `level-datum.ts`) is a height of
 * the model. This is the one conversion between the two, on the canonical sum (`totalYupOffset`): the storeys' floors
 * (`storey-origin.ts`), the contours of a site plan and the level marks of a section or elevation, in the app and in the headless
 * engine (`ifcsheet build`, its PDF and DXF), all read it here.
 */

import { totalYupOffset, type RenderFrameInfo } from '@ifc-lite/geometry/world-frame';
import type { Pt } from './draft-types.js';
import { drawingToWorld, type DrawingPlane } from './world-frame.js';

/** What a model's meshes took off every height, metres: its origin shift's y and its RTC offset's Z (`originShift.y + rtc.z`). 0 for a model near the origin. */
export function renderHeightDatum(frame: RenderFrameInfo | null | undefined): number {
  return totalYupOffset(frame).y;
}

/** The model height (the file's Z, metres) of `renderY`, a height in the frame `frame` describes. A model near the origin keeps its number bit for bit. */
function modelHeightOf(renderY: number, frame: RenderFrameInfo | null | undefined): number {
  const datum = renderHeightDatum(frame);
  return datum === 0 ? renderY : renderY + datum;
}

/** The model height a drawing point of a section or elevation stands for; a level mark there reads it less the project's ±0.00 (`levelMarkAt`). */
export function levelHeightAt(plane: DrawingPlane, p: Pt, frame: RenderFrameInfo | null | undefined): number {
  return modelHeightOf(drawingToWorld(plane, p).y, frame);
}
