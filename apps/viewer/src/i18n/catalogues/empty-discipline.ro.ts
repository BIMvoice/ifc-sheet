/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `empty-discipline.en.ts`. */
export const emptyDisciplineRo = {
  'emptyDiscipline.blank': 'Planul este gol.',
  'emptyDiscipline.structural': 'Planul de structură nu a fost creat.',
  'emptyDiscipline.foundation': 'Planul de fundații nu a fost creat.',
  'emptyDiscipline.roof': 'Planul de acoperiș nu a fost creat.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
