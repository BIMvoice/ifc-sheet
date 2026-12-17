/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Label presets matching (#1076): the source-model condition and the wildcard hint on a condition's value. */
export const labelPresetsMatchRo = {
  'labelPreset.by.model': 'Model',
  'labelPreset.valueHint': 'Într-o valoare, * ține locul oricăror caractere, iar ? al unuia singur: GE* ia orice valoare care începe cu GE.',
} as const satisfies Record<string, TranslationValue>;
