/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A detail's crop stops its drawing, not its dimensions and level marks: LEVELALL stands its marks beside the crop, and a chain through the layers of a wall the crop cuts stands beyond the crop's
 * edge (`dimall/detail-plan.ts` in the engine), and the sheet prints it whole, as the engine's sheet does (`sheet-annotations.ts`).
 */

import type { DraftEntity } from '@/drafting/types';

/** Whether the sheet prints `e` past the crop of `view`: a dimension or a level mark on a detail. */
export const printsPastCrop = (view: { detail?: unknown } | undefined, e: DraftEntity): boolean => view?.detail !== undefined && (e.shape.type === 'dimension' || e.shape.type === 'level');
