/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `text-align.en.ts` (#977). */
export const textAlignRo = {
  'textAlign.label': 'Aliniere',
  'textAlign.figure': 'Valoarea pe linie',
  'textAlign.left': 'La stânga',
  'textAlign.center': 'La centru',
  'textAlign.right': 'La dreapta',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
