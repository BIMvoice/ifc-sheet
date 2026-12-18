/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** A sheet of plans waiting for all its plans before it is sized to what they draw (`plan-slots.ts`). */
export const planSlotsEn = {
  'sheet.heldPlans': 'Drawing plans…',
} as const satisfies Record<string, TranslationValue>;
