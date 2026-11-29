/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Books: named, non-exclusive selections of the project's sheets, each in its own order, printed as one PDF for
 * one recipient (an electrician's book, a finishes book). A book holds sheet ids only: a sheet keeps its number
 * (A-201) in every book, and a sheet that is deleted just drops out of the books that named it. The app's
 * "Issue the set" and `ifcsheet build --book` read a book the same way, here.
 */

import { holdsRegister, type RegisterInput } from './drawing-register.js';
import type { ProjectSheet } from './document.js';

export interface SheetBook {
  id: string;
  name: string;
  /** The sheets of the book, in the order they print. A sheet may be in several books. */
  sheetIds: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The books of a project file. What is not a book (no id, no name) is dropped, and so is a second book of an id already read; a sheet id is kept once. */
export function readSheetBooks(raw: unknown): SheetBook[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SheetBook[] = [];
  for (const b of raw) {
    if (!isObject(b) || typeof b.id !== 'string' || b.id === '' || typeof b.name !== 'string' || b.name.trim() === '' || seen.has(b.id)) continue;
    seen.add(b.id);
    const ids = Array.isArray(b.sheetIds) ? b.sheetIds.filter((s): s is string => typeof s === 'string') : [];
    out.push({ id: b.id, name: b.name, sheetIds: [...new Set(ids)] });
  }
  return out;
}

/**
 * The sheets of `book`, in the book's order. An id that names no sheet (the sheet was deleted) is skipped. With `registerFirst` (the
 * project's schedules) the sheet that holds the drawing register comes first even when the book did not tick it, so the book opens with
 * its own drawing list: the register lists the sheets it is drawn among, which are these.
 */
export function sheetsOfBook<S extends Pick<ProjectSheet, 'id' | 'viewports'>>(
  sheets: readonly S[], book: Pick<SheetBook, 'sheetIds'>, options: { registerFirst?: RegisterInput['schedules'] } = {},
): S[] {
  const byId = new Map(sheets.map((s) => [s.id, s]));
  const ticked = book.sheetIds.flatMap((id) => { const s = byId.get(id); return s ? [s] : []; });
  if (!options.registerFirst) return ticked;
  const register = sheets.filter((s) => holdsRegister(s, options.registerFirst));
  return [...register, ...ticked.filter((s) => !register.includes(s))];
}

/** The book a person named: its id, else its name (case ignored). */
export function findSheetBook(books: readonly SheetBook[], query: string): SheetBook | undefined {
  const q = query.trim().toLowerCase();
  return books.find((b) => b.id === query) ?? books.find((b) => b.name.trim().toLowerCase() === q);
}

/** What the command line says of a book it cannot find: the names it does have. */
export function unknownBookMessage(query: string, books: readonly SheetBook[]): string {
  return books.length === 0 ? `no book "${query}": the project has no book.` : `no book "${query}"; the project's books are: ${books.map((b) => `"${b.name}"`).join(', ')}.`;
}
