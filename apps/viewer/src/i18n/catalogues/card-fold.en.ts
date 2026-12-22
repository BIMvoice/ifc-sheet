/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Putting away the card at the side of a sheet or a drawing, to reach what is under it, and bringing it back. */
export const cardFoldEn = {
  'cardFold.hide': 'Hide this card',
  'cardFold.hideTitle': 'Hide this card to reach the drawing under it',
  'cardFold.show': 'Show the card',
} as const satisfies Record<string, TranslationValue>;
