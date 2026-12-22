/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Verificarea desenelor cu mai multe modele deschise, toate ascunse (#994). */
export const drawingCheckHiddenRo = {
  'drawingCheck.refused.allHidden': 'Toate modelele deschise sunt ascunse: afișați unul, iar verificarea desenează planșele din modelele afișate.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
