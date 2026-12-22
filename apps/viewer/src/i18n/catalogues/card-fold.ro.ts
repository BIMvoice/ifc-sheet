/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Ascunderea cardului de lângă o planșă sau un desen, pentru a ajunge la ce este sub el, și readucerea lui. */
export const cardFoldRo = {
  'cardFold.hide': 'Ascunde acest card',
  'cardFold.hideTitle': 'Ascunde acest card pentru a ajunge la desenul de sub el',
  'cardFold.show': 'Arată cardul',
} as const satisfies Record<string, TranslationValue>;
