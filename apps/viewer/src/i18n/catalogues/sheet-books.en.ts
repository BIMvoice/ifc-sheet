/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

export const sheetBooksEn = {
  'books.title': 'Books',
  'books.hint': 'A book is a named selection of sheets for one recipient, in an order of its own. A sheet can be in several books and keeps its number in each.',
  'books.choose': 'Book',
  'books.none': 'All sheets (no book)',
  'books.new': 'New book',
  'books.defaultName': 'Book {n}',
  'books.copyName': '{name} copy',
  'books.rename': 'Book name',
  'books.duplicate': 'Duplicate',
  'books.delete': 'Delete book',
  'books.sheets': 'Sheets of the book',
  'books.noSheets': 'This project has no sheet yet.',
  'books.moveUp': 'Move {number} up',
  'books.moveDown': 'Move {number} down',
  'books.pdf': 'PDF of the book',
  'books.pdfHint': 'One PDF with the drawing list first, then the ticked sheets in this order. Page numbers follow the book; sheet numbers do not change. Printing a book does not record an issue.',
} as const satisfies Record<string, TranslationValue>;
