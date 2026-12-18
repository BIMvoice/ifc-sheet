/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { ProjectView, SheetViewport } from './document.js';
import { viewExtent, type ModelExtent } from './drawing-set.js';

/** The room a viewport's drawing has (metres on the drawing): its own (`SheetViewport.room`, a plan sized to what it draws), else the model's extent's. */
export function slotOf(vp: Pick<SheetViewport, 'room'>, view: ProjectView, extent: ModelExtent): { w: number; h: number } {
  return vp.room ?? viewExtent(view, extent);
}
