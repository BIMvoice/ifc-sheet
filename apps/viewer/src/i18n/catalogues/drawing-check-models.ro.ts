/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Verificarea desenelor cu mai multe modele deschise (#994). */
export const drawingCheckModelsRo = {
  'drawingCheckModels.together': 'Desenat din modelele deschise împreună: {list}.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
