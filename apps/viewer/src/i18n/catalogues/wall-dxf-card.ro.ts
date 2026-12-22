/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `wall-dxf-card.en.ts` (#1055). Term choices: `../ro-glossary.md`. */
export const wallDxfCardRo = {
  'wall.dxf.title': 'Export',
  'wall.dxf.hint': 'Planșa {number} ca DXF pentru un program CAD, sau ca SVG, așa cum e desenată. Opțiunile DXF schimbă doar DXF-ul.',
  'wall.dxf.export': 'Exportă DXF',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
