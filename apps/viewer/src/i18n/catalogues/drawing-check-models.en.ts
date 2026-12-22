/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The drawing check with several models open (#994): the line that names the models the sheets were drawn from. */
export const drawingCheckModelsEn = {
  'drawingCheckModels.together': 'Drawn from the models open together: {list}.',
} as const satisfies Record<string, TranslationValue>;
