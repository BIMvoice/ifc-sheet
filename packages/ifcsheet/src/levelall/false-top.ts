/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { ViewDetail } from '../document.js';
import type { DraftEntity } from '../draft-types.js';

/** Heights closer than this are the same (metres), as `planLevels` takes them. */
const SAME_HEIGHT = 0.01;

/**
 * Whether `draft` is a level mark LEVELALL once put at the top of a detail as the top of the building, where only the detail's crop ends.
 * LEVELALL makes none now (`planLevels`), but a project saved before has it, and its height is no height of the building: it is not printed.
 * A mark a person placed has no `levelAll` key, and a top that stands below the crop's edge is the building's own: both print.
 */
export function falseTopMark(view: { detail?: Pick<ViewDetail, 'max'> } | undefined, draft: Pick<DraftEntity, 'shape' | 'params'>): boolean {
  const { shape } = draft;
  return view?.detail !== undefined && shape.type === 'level' && draft.params.levelAll === 'top' && (shape.ref?.at ?? shape.p).y >= view.detail.max.y - SAME_HEIGHT;
}
