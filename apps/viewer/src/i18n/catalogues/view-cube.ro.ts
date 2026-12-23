/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the faces of the view cube. */
export const viewCubeRo = {
  'viewCube.front': 'FAȚĂ',
  'viewCube.back': 'SPATE',
  'viewCube.top': 'SUS',
  'viewCube.bottom': 'JOS',
  'viewCube.right': 'DREAPTA',
  'viewCube.left': 'STÂNGA',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
