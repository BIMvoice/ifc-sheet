/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `wall-dxf-card.en.ts` (#1055). Term choices: `../ro-glossary.md`. */
export const wallDxfCardRo = {
  'wall.dxf.title': 'Export DXF',
  'wall.dxf.hint': 'Alege straturile și unitățile fișierului pentru planșa {number}, apoi exportă.',
  'wall.dxf.export': 'Exportă DXF',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
