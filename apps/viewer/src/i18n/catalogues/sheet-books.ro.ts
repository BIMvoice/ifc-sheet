/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

export const sheetBooksRo = {
  'books.title': 'Dosare',
  'books.hint': 'Un dosar este o selecție de planșe cu nume, pentru un destinatar, într-o ordine proprie. O planșă poate fi în mai multe dosare și își păstrează numărul în fiecare.',
  'books.choose': 'Dosar',
  'books.none': 'Toate planșele (fără dosar)',
  'books.new': 'Dosar nou',
  'books.defaultName': 'Dosar {n}',
  'books.copyName': '{name} copie',
  'books.rename': 'Numele dosarului',
  'books.duplicate': 'Duplică',
  'books.delete': 'Șterge dosarul',
  'books.sheets': 'Planșele dosarului',
  'books.noSheets': 'Proiectul nu are încă nicio planșă.',
  'books.moveUp': 'Mută {number} mai sus',
  'books.moveDown': 'Mută {number} mai jos',
  'books.pdf': 'PDF al dosarului',
  'books.pdfHint': 'Un singur PDF cu lista desenelor pe prima pagină, apoi planșele bifate în această ordine. Paginile se numerotează după dosar; numerele planșelor nu se schimbă. Tipărirea unui dosar nu înregistrează o emitere.',
} as const satisfies Record<string, TranslationValue>;
