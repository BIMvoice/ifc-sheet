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
import { DEFAULT_TITLE_BLOCK_METRICS, standardCaptionsFor, standardTitleBlock } from './title-block-standard.js';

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

/** The cut of a set to one book: its sheets, or why there is no book to print. */
export type BookCut<S> = { ok: true; book: SheetBook; sheets: S[] } | { ok: false; reason: 'unknown' | 'empty'; message: string };

/**
 * The one cut `ifcsheet build --book` and the MCP export make: the book a person named (`findSheetBook`), its sheets in its order with the
 * drawing register first (`sheetsOfBook`), and the words of the two refusals (no such book, a book that holds no sheet of the project).
 */
export function cutToBook<S extends Pick<ProjectSheet, 'id' | 'viewports'>>(
  sheets: readonly S[], books: readonly SheetBook[], query: string, options: { registerFirst?: RegisterInput['schedules'] } = {},
): BookCut<S> {
  const book = findSheetBook(books, query);
  if (!book) return { ok: false, reason: 'unknown', message: unknownBookMessage(query, books) };
  const cut = sheetsOfBook(sheets, book, options);
  if (cut.length === 0) return { ok: false, reason: 'empty', message: `the book "${book.name}" holds no sheet of the project.` };
  return { ok: true, book, sheets: cut };
}

/** A book's sheets carry their page of the book ("Page 2/5") in the built-in title block; a layout of the project's own is left as it is. */
export function withBookPages<D extends { titleBlockTemplate?: unknown }>(document: D, language: Parameters<typeof standardCaptionsFor>[0]): D {
  return document.titleBlockTemplate ? document : { ...document, titleBlockTemplate: standardTitleBlock(standardCaptionsFor(language), DEFAULT_TITLE_BLOCK_METRICS, { bookPage: true }) };
}
