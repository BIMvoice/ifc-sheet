/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** How many doors of a size are hinged on each side, in the opening row of the door schedule: "right 3 / left 2 / not known 1". */
import type { TranslationValue } from '../types';

export const doorHandsEn = {
  'joinery.hand.right': 'right',
  'joinery.hand.left': 'left',
  'joinery.hand.other': 'other',
  'joinery.hand.unknown': 'not known',
} as const satisfies Record<string, TranslationValue>;
