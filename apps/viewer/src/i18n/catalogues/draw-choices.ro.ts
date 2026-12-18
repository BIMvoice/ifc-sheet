/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `draw-choices.en.ts`. Term choices: `../ro-glossary.md`. */
export const drawChoicesRo = {
  'drawChoices.eraseSource': 'Șterge originalul',
  'drawChoices.mirrorFirst': 'Faceți clic pe primul punct al axei de simetrie:',
  'drawChoices.mirrorSecond': 'Faceți clic pe al doilea punct al axei de simetrie:',
  'drawChoices.lineNext': 'Faceți clic pe punctul următor. Închide unește ultimul punct cu primul; Gata încheie:',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
