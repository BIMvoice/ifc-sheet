/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';
import type { TranslationKey } from '../en';

/** Romanian for `line-style-plain.en.ts`. Term choices: `../ro-glossary.md`. */
export const lineStylePlainRo = {
  'lineStylePlain.prompt': 'Alegeți o grosime, un tip de linie, o culoare sau oricare dintre ele, apoi faceți clic pe liniile desenului. RESET le dă înapoi creionul lor:',
  'lineStylePlain.reset': 'Faceți clic pe linii ca să primească înapoi creionul lor, sau alegeți un creion ca să le restilizați:',
  'lineStylePlain.colour': 'Culoare',
  'lineStylePlain.palette': 'Desenați o linie a desenului cu alt creion',
  'lineStylePlain.cutOutline': 'Conturul secționat își păstrează creionul: acest instrument restilizează liniile văzute dincolo de secțiune. Ca să desenați altfel secțiunea acestui element, alegeți-l și deschideți Grafica acestui element.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
