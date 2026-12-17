/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the below-ground choice (`below-ground.en.ts`). Term choices: `../ro-glossary.md`. */
export const belowGroundRo = {
  'belowGround.label': 'Sub nivelul terenului',
  'belowGround.outline': 'Conturul',
  'belowGround.all': 'Toate liniile ascunse',
  'belowGround.none': 'Nimic',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
