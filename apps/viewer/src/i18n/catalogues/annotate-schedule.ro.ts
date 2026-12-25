/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

export const annotateScheduleRo = {
  'wall.annotateSchedule.added': 'S-a adăugat planșa {number}: {name}.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
