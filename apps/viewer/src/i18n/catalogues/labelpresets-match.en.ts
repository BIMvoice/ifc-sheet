/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Label presets matching (#1076): the source-model condition and the wildcard hint on a condition's value. */
export const labelPresetsMatchEn = {
  'labelPreset.by.model': 'Model',
  'labelPreset.valueHint': 'In a value, * stands for any characters and ? for one: GE* takes every value that starts with GE.',
} as const satisfies Record<string, TranslationValue>;
