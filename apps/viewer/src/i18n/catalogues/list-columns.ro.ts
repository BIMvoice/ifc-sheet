/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the columns a list offers. Term choices: `../ro-glossary.md`. */
export const listColumnsRo = {
  'lists.column.class': 'Clasă',
  'lists.column.type': 'Tip',
  'lists.column.world': '{axis} global',
  'lists.column.zone': 'Zonă: {name}',
  'lists.column.zoneVolume': 'Volumul zonei: {name}',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
