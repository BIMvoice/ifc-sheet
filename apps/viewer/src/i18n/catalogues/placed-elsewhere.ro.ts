/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the notice about a drawing that is on another sheet already (`placed-elsewhere.en.ts`). Term choices: `../ro-glossary.md`. */
export const placedElsewhereRo = {
  'placedElsewhere.notice': '{name} este deja pe {sheets}.',
  'placedElsewhere.here': '{name} este deja pe această planșă.',
  'placedElsewhere.place': 'Pune-l și aici',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
