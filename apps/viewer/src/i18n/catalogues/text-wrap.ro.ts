/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `text-wrap.en.ts` (#978). */
export const textWrapRo = {
  'textAlign.justify': 'Justificat',
  'textWrap.width': 'Lățime (mm)',
  'textWrap.none': 'Fără lățime',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
