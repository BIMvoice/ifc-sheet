/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The choice of what an elevation draws below its ground line (outline, every hidden line, nothing). */
export const belowGroundEn = {
  'belowGround.label': 'Below the ground',
  'belowGround.outline': 'Outline',
  'belowGround.all': 'Every hidden line',
  'belowGround.none': 'Nothing',
} as const satisfies Record<string, TranslationValue>;
