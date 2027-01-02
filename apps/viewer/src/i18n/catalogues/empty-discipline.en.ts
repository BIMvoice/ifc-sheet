/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** "Add a drawing" says why a structural, foundation or roof plan was not made: the model has nothing for it to draw. */
export const emptyDisciplineEn = {
  'emptyDiscipline.structural.notBearing': 'No structural plan was made. The model marks none of the walls, slabs, columns or beams on {level} as load-bearing (LoadBearing).',
  'emptyDiscipline.structural.none': 'No structural plan was made. The model has no walls, slabs, columns or beams on {level}.',
  'emptyDiscipline.foundation.notBearing': 'No foundation plan was made. The model marks the walls of its lowest storey as not load-bearing (LoadBearing), and has no footings or ground slab.',
  'emptyDiscipline.foundation.none': 'No foundation plan was made. The model has no footings, no ground slab and no walls below ground.',
  'emptyDiscipline.roof.none': 'No roof plan was made. The model has no roof.',
} as const satisfies Record<string, TranslationValue>;
