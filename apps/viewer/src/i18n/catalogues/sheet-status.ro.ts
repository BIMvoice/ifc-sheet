/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the status printed on every sheet (`sheet-status.en.ts`). Term choices: `../ro-glossary.md`. */
export const sheetStatusRo = {
  'sheetStatus.label': 'Stadiul pe fiecare planșă',
  'sheetStatus.none': 'Fără',
  'sheetStatus.preliminary': 'Preliminar',
  'sheetStatus.information': 'Pentru informare',
  'sheetStatus.approval': 'Pentru aprobare',
  'sheetStatus.tender': 'Pentru licitație',
  'sheetStatus.notForConstruction': 'Nu se folosește la execuție',
  'sheetStatus.construction': 'Pentru execuție',
  'sheetStatus.asBuilt': 'Conform execuției',
  'sheetStatus.own': 'Altul…',
  'sheetStatus.ownText': 'Textul stadiului',
  'sheetStatus.inList': 'Stadiu',
  'sheetStatus.hint': 'Se tipărește lângă cartuș, pe ecran și în toate fișierele, și în lista de planșe din PDF. Rămâne până îl schimbați.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
