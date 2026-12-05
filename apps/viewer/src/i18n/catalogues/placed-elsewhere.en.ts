/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** "Add a drawing" for a drawing that is on another sheet already: say where, and offer to place it here too. */
export const placedElsewhereEn = {
  'placedElsewhere.notice': '{name} is already on {sheets}.',
  'placedElsewhere.here': '{name} is already on this sheet.',
  'placedElsewhere.place': 'Place it here too',
} as const satisfies Record<string, TranslationValue>;
