/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The start page's word on work autosaved in this browser on an earlier visit. */
export const keptWorkEn = {
  'keptWork.title': 'Your earlier work is kept in this browser.',
  'keptWork.body': 'Open the same IFC file again and its sheets come back as you left them.',
  'keptWork.recent': 'Opened here before: {names}',
} as const satisfies Record<string, TranslationValue>;
