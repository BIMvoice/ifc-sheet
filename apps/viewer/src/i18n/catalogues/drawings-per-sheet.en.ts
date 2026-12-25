/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

export const drawingsPerSheetEn = {
  'wall.perSheet.label': 'Drawings per sheet',
  'wall.perSheet.two': 'Two',
  'wall.perSheet.fit': 'As many as fit',
} as const satisfies Record<string, TranslationValue>;
