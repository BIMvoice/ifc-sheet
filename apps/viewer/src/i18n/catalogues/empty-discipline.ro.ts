/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `empty-discipline.en.ts`. */
export const emptyDisciplineRo = {
  'emptyDiscipline.structural.notBearing': 'Planul de structură nu a fost creat. Modelul nu marchează ca portant niciun perete, nicio placă, niciun stâlp și nicio grindă de pe {level} (LoadBearing).',
  'emptyDiscipline.structural.none': 'Planul de structură nu a fost creat. Modelul nu are pereți, plăci, stâlpi sau grinzi pe {level}.',
  'emptyDiscipline.foundation.notBearing': 'Planul de fundații nu a fost creat. Modelul marchează pereții celui mai de jos nivel ca neportanți (LoadBearing) și nu are fundații sau placă pe sol.',
  'emptyDiscipline.foundation.none': 'Planul de fundații nu a fost creat. Modelul nu are fundații, placă pe sol sau pereți sub pământ.',
  'emptyDiscipline.roof.none': 'Planul de acoperiș nu a fost creat. Modelul nu are acoperiș.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
