/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

export const placeAllRo = {
  'placeAll.prompt': {
    one: '{count} de adăugat, arătat estompat: Enter sau un clic îl pune, Esc nu adaugă nimic',
    few: '{count} de adăugat, arătate estompat: Enter sau un clic le pune, Esc nu adaugă nimic',
    other: '{count} de adăugat, arătate estompat: Enter sau un clic le pune, Esc nu adaugă nimic',
  },
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
