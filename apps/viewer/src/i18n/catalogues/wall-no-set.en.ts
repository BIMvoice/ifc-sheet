/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The page shown when the opened model gave nothing to draw: what to do next. */
export const wallNoSetEn = {
  'wallNoSet.next': 'Drawings are made from the walls, slabs and other elements of an IFC model, and this file gave none. Open another file, or look at the demo project.',
  'wallNoSet.choose': 'Open another IFC file',
  'wallNoSet.demo': 'Open the demo project',
} as const satisfies Record<string, TranslationValue>;
