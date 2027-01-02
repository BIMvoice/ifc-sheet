/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** A blank structural, foundation or roof plan in a project says it is blank; "Add a drawing" says a structural, foundation or roof plan was not made; why follows, in the engine's words (`emptyDisciplineWhy`). */
export const emptyDisciplineEn = {
  'emptyDiscipline.blank': 'This plan is blank.',
  'emptyDiscipline.structural': 'No structural plan was made.',
  'emptyDiscipline.foundation': 'No foundation plan was made.',
  'emptyDiscipline.roof': 'No roof plan was made.',
} as const satisfies Record<string, TranslationValue>;
