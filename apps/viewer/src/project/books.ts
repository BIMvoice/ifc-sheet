/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Books (`sheet-books.ts` in the engine): making, renaming, duplicating and deleting one, ticking sheets into it and putting them in
 * order. Each change is one undo step; the project is marked as changed. Nothing here touches a sheet: a sheet's number is the
 * same in every book it is in.
 */

import { create } from 'zustand';
import type { SheetBook } from '@bimvoice/ifcsheet';
import { runAsOneUndoStep } from '@/drafting/draft-store';
import { useProjectStore } from './project-store';
import { freshProjectId } from './view-defaults';

const booksOf = (): SheetBook[] => useProjectStore.getState().books ?? [];

/** Writes `books` (an empty list as absent, so a project with no book saves as before) as one undo step. */
function setBooks(change: (books: SheetBook[]) => SheetBook[]): void {
  runAsOneUndoStep(() => {
    const next = change(booksOf());
    useProjectStore.setState({ books: next.length > 0 ? next : undefined, dirty: true });
  });
}

const patch = (id: string, change: (b: SheetBook) => SheetBook) => (books: SheetBook[]): SheetBook[] => books.map((b) => (b.id === id ? change(b) : b));

/** A new, empty book; returns its id. */
export function addBook(name: string): string {
  const id = freshProjectId('book');
  setBooks((books) => [...books, { id, name: name.trim() || name, sheetIds: [] }]);
  return id;
}

export function renameBook(id: string, name: string): void {
  if (name.trim() === '') return;
  setBooks(patch(id, (b) => ({ ...b, name: name.trim() })));
}

/** A copy of the book with the name `name`; returns its id, or null when `id` is no book. */
export function duplicateBook(id: string, name: string): string | null {
  const source = booksOf().find((b) => b.id === id);
  if (!source) return null;
  const copy = freshProjectId('book');
  setBooks((books) => [...books, { id: copy, name, sheetIds: [...source.sheetIds] }]);
  return copy;
}

export function deleteBook(id: string): void {
  setBooks((books) => books.filter((b) => b.id !== id));
}

/** Ticks `sheetId` into the book (at its end) or out of it. */
export function setSheetInBook(id: string, sheetId: string, on: boolean): void {
  setBooks(patch(id, (b) => {
    const has = b.sheetIds.includes(sheetId);
    return on === has ? b : { ...b, sheetIds: on ? [...b.sheetIds, sheetId] : b.sheetIds.filter((s) => s !== sheetId) };
  }));
}

/** Moves a sheet of the book one place up (`-1`) or down (`1`) among the sheets the book shows: past an id whose sheet was deleted. */
export function moveSheetInBook(id: string, sheetId: string, by: -1 | 1): void {
  const live = new Set(useProjectStore.getState().sheets.map((s) => s.id));
  setBooks(patch(id, (b) => {
    const at = b.sheetIds.indexOf(sheetId);
    let to = at + by;
    while (to >= 0 && to < b.sheetIds.length && !live.has(b.sheetIds[to])) to += by;
    if (at < 0 || to < 0 || to >= b.sheetIds.length) return b;
    const ids = [...b.sheetIds];
    [ids[at], ids[to]] = [ids[to], ids[at]];
    return { ...b, sheetIds: ids };
  }));
}

/**
 * The sheets while a book is being printed: the sheets are the book's, so the register lists only them and the title block's `{Page}` reads
 * "n/m" of the book. Set for the time the sheets are drawn (`issue/run.ts`) and cleared after; null otherwise.
 */
export const useBookPrint = create<{ sheetIds: string[] | null }>()(() => ({ sheetIds: null }));

/** `sheets` as printed: the book's own, in its order, while a book is printed; else as they are. */
export function printedSheets<S extends { id: string }>(sheets: readonly S[], sheetIds: readonly string[] | null): readonly S[] {
  if (!sheetIds) return sheets;
  const byId = new Map(sheets.map((s) => [s.id, s]));
  return sheetIds.flatMap((id) => { const s = byId.get(id); return s ? [s] : []; });
}
