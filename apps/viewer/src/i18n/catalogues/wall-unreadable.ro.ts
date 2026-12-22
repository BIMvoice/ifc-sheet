/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

export const wallUnreadableRo = {
  'wall.intro.unreadable': '{name} nu a putut fi citit: nu conține date IFC. Deschideți un fișier IFC.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
