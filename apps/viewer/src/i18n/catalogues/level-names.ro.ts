/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `level-names.en.ts` (#979). */
export const levelNamesRo = {
  'levelNames.show': 'Numele nivelurilor la cotele de nivel',
  'levelNames.hint': 'Tipăriți numele nivelului din model lângă cota fiecărui semn de nivel al acestui desen care se află la un nivel',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
