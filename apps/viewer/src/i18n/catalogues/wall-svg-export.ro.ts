/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `wall-svg-export.en.ts`. Term choices: `../ro-glossary.md`. */
export const wallSvgExportRo = {
  'wall.export.open': 'Exportă',
  'wall.svg.export': 'Exportă SVG',
  'wall.svg.hint': 'Un SVG păstrează planșa așa cum e desenată, pentru o pagină web sau un program de ilustrație.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
