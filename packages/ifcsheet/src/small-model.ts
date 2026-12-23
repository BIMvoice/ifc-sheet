/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The scales of a small model: a washbasin, a bolt, a precast piece. The set's scales begin at 1:50, where an element 0.5 m wide is 10 mm on
 * the sheet, so it was a speck beside its own title. Whether a model is small is read from the whole model, not from one drawing, so every
 * sheet of the set and every later layout of one answers alike, and a building's narrow facade is never drawn finer than its plan.
 */

import type { ModelExtent } from './drawing-set.js';

/** A model no side of which is longer than this, metres, is one element or a few, not a building. */
export const SMALL_MODEL_M = 2;
/** A millimetre for the rounding of a coordinate, so a piece exactly 2 m long is small wherever it stands. */
const ROUNDING_M = 0.001;
/** The scales a small model's drawings are tried at before the set's own, most detailed first. */
export const SMALL_MODEL_SCALES = [5, 10, 20] as const;

/** Whether every side of the model is at most `SMALL_MODEL_M`, to the millimetre. */
export function isSmallModel(extent: Pick<ModelExtent, 'min' | 'max'>): boolean {
  return (['x', 'y', 'z'] as const).every((k) => extent.max[k] - extent.min[k] <= SMALL_MODEL_M + ROUNDING_M);
}
