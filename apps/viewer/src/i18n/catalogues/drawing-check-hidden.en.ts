/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The drawing check with several models open and every one hidden (#994): it draws the sheets from the models shown. */
export const drawingCheckHiddenEn = {
  'drawingCheck.refused.allHidden': 'Every model open is hidden: show one, and the check draws the sheets from the models shown.',
} as const satisfies Record<string, TranslationValue>;
