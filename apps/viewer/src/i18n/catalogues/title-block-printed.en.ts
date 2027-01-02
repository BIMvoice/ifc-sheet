/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What the title block form says of a filled field the layout in use has no place for (`project/title-block-visible.ts`). */
export const titleBlockPrintedEn = {
  'titleBlockPrinted.not': 'Not printed: the title block layout in use has no place for it.',
} as const satisfies Record<string, TranslationValue>;
