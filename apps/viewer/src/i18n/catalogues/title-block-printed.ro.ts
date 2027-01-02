/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for a filled field the title block layout does not print (`title-block-printed.en.ts`). */
export const titleBlockPrintedRo = {
  'titleBlockPrinted.not': 'Nu se tipărește: cartușul folosit nu are loc pentru acest câmp.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
