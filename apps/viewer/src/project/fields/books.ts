/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { readSheetBooks, type SheetBook } from '@bimvoice/ifcsheet';
import { optionalField } from './define';

declare module '../types' {
  interface ProjectFieldTypes {
    /**
     * Books: named, non-exclusive selections of sheets, each in its own order, printed as one PDF for one recipient (`sheet-books.ts` in
     * the engine). A book holds sheet ids; a sheet deleted from the project just drops out of the books that named it. Absent: none.
     */
    books?: SheetBook[];
  }
}

/** Written only when there is one, so a project that never made a book saves exactly as before. Undo puts back the books a step changed. */
export const booksField = {
  ...optionalField('books', (raw) => {
    const books = readSheetBooks(raw.books);
    return books.length > 0 ? { books } : {};
  }),
  heldByUndo: true,
} as const;

/** Registered by this file (`./registered.ts`): found there, not listed. */
export const registeredFields = [booksField] as const;
declare module './registered' {
  interface RegisteredFieldKeys {
    books: true;
  }
}
