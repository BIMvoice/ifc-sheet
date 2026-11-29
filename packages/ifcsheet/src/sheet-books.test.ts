/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import { findSheetBook, readSheetBooks, sheetsOfBook, unknownBookMessage } from './sheet-books.js';

describe('sheet books', () => {
  it('reads books and drops what is not one, a repeated id and a repeated sheet', () => {
    const books = readSheetBooks([{ id: 'a', name: 'Electrician', sheetIds: ['s1', 's2', 's1', 7] }, { id: 'a', name: 'Again', sheetIds: [] }, { id: 'b', name: ' ' }, 'x', { id: 'c', name: 'C' }]);
    expect(books).toEqual([{ id: 'a', name: 'Electrician', sheetIds: ['s1', 's2'] }, { id: 'c', name: 'C', sheetIds: [] }]);
    expect(readSheetBooks(undefined)).toEqual([]);
  });

  it('lists a book\'s sheets in its order and skips a deleted one', () => {
    const sheets = ['s1', 's2', 's3'].map((id) => ({ id }));
    expect(sheetsOfBook(sheets, { sheetIds: ['s3', 'gone', 's1'] }).map((s) => s.id)).toEqual(['s3', 's1']);
  });

  it('finds a book by id or name, and names the books in the refusal', () => {
    const books = readSheetBooks([{ id: 'a', name: 'Electrician', sheetIds: [] }]);
    expect(findSheetBook(books, 'electrician')?.id).toBe('a');
    expect(findSheetBook(books, 'a')?.name).toBe('Electrician');
    expect(findSheetBook(books, 'x')).toBeUndefined();
    expect(unknownBookMessage('x', books)).toBe('no book "x"; the project\'s books are: "Electrician".');
  });
});
