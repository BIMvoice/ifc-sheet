/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `dimension-leaders.en.ts`. Term choices: `../ro-glossary.md`. */
export const dimensionLeadersRo = {
  'standards.dim.figureLeader': 'Linia de indicație a cotei mutate',
  'standards.dim.figureLeader.straight': 'Dreaptă',
  'standards.dim.figureLeader.arc': 'Arc',
  'standards.dim.figureLeader.none': 'Fără',
  'standards.dim.extMode': 'Linii de ajutor',
  'standards.dim.extMode.gap': 'Distanță de la obiect',
  'standards.dim.extMode.fixed': 'Lungime fixă',
  'standards.dim.extLength': 'Lungime de la linia de cotă (mm)',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
