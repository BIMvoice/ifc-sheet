/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ISO7200_CAPTIONS_RO } from '@bimvoice/ifcsheet';
import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `title-block-iso7200.en.ts`. Term choices: `../ro-glossary.md`. */
export const titleBlockIso7200Ro = {
  ...ISO7200_CAPTIONS_RO,
  'tblayout.useIso7200': 'Folosește cartușul ISO 7200',
  'tblayout.iso7200Hint': 'Câmpurile de date din ISO 7200:2004 (SR EN ISO 7200, DIN EN ISO 7200), în lățimea standard de 180 mm: proprietar și titlu, număr de identificare, index revizie, data emiterii, foaia și numărul de foi, limba, formatul, aprobarea și întocmitorul. Așezarea căsuțelor este a noastră, nu figura standardului. Înlocuiește macheta de acum (anularea o readuce) și rămâne modificabilă; lista de verificare numește un câmp obligatoriu rămas gol.',
  'tblayout.iso7200Language': 'Denumirile în',
  'wall.tb.documentNumberHint': 'Gol: numărul proiectului și numărul planșei',
  'wall.tb.documentTypeHint': 'Gol: felul desenului de pe planșă (plan, fațadă, secțiune)',
  'wall.tb.documentStatusHint': 'Gol: stadiul pe fiecare planșă; fără el, Emis după emitere, altfel În pregătire',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
