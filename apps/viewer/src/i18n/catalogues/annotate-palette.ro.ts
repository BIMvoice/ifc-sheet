/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `annotate-palette.en.ts`. Term choices: `../ro-glossary.md` (a dimension is a "cotă"). */
export const annotatePaletteRo = {
  'annotatePalette.dimLinear': 'Cotă liniară',
  'annotatePalette.dimRadius': 'Cotă de rază',
  'annotatePalette.dimDiameter': 'Cotă de diametru',
  'annotatePalette.dimAngular': 'Cotă unghiulară',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
