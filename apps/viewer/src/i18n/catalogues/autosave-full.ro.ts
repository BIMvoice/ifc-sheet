/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the full-storage notice (`autosave-full.en.ts`). Term choices: `../ro-glossary.md`. */
export const autosaveFullRo = {
  'autosaveFull.notice': 'Spațiul de stocare al browserului pentru IfcSheet este plin, deci desenele dvs. nu se mai salvează automat. Salvați acum proiectul într-un fișier pentru a vă păstra munca. Salvarea îi permite și lui IfcSheet să șteargă salvări automate mai vechi pentru a face loc.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
