/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** How a text, a tag or a leader is aligned, and where a dimension's figure stands along its line (#977). */
export const textAlignEn = {
  'textAlign.label': 'Alignment',
  'textAlign.figure': 'Value along the line',
  'textAlign.left': 'Left',
  'textAlign.center': 'Centre',
  'textAlign.right': 'Right',
} as const satisfies Record<string, TranslationValue>;
