/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The command palette's names for the dimension tools, whose ribbon names ("Linear", "Radius") stand under a Dimension group and say too little on their own. */
export const annotatePaletteEn = {
  'annotatePalette.dimLinear': 'Linear dimension',
  'annotatePalette.dimRadius': 'Radius dimension',
  'annotatePalette.dimDiameter': 'Diameter dimension',
  'annotatePalette.dimAngular': 'Angular dimension',
} as const satisfies Record<string, TranslationValue>;
