/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** A text that wraps in a width and lies justified (#978). */
export const textWrapEn = {
  'textAlign.justify': 'Justified',
  'textWrap.width': 'Width (mm)',
  'textWrap.none': 'No width',
} as const satisfies Record<string, TranslationValue>;
