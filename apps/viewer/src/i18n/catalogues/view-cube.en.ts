/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The faces of the view cube. Short: a face is 60 px wide. */
export const viewCubeEn = {
  'viewCube.front': 'FRONT',
  'viewCube.back': 'BACK',
  'viewCube.top': 'TOP',
  'viewCube.bottom': 'BTM',
  'viewCube.right': 'RIGHT',
  'viewCube.left': 'LEFT',
} as const satisfies Record<string, TranslationValue>;
