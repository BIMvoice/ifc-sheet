/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Pagina afișată când modelul deschis nu a dat nimic de desenat: ce urmează. */
export const wallNoSetRo = {
  'wallNoSet.next': 'Desenele se fac din pereții, planșeele și celelalte elemente ale unui model IFC, iar acest fișier nu a dat niciunul. Deschideți alt fișier sau uitați-vă la proiectul demonstrativ.',
  'wallNoSet.choose': 'Deschide alt fișier IFC',
  'wallNoSet.demo': 'Deschide proiectul demonstrativ',
} as const satisfies Record<string, TranslationValue>;
