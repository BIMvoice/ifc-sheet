/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A book of a loaded project (`books`, named selections of sheets): `ifcsheet_export_pdf` with `book` prints the set cut down to the
 * book as `ifcsheet build --project --book` does, through the engine's own cut (`cutToBook`): the sheets in the book's order with the
 * drawing register first, the page of the book ("Page 2/5") in the built-in title block, the same two refusals.
 */

import { cutToBook, readProjectLanguage, readProjectSet, readSchedule, withBookPages } from '@bimvoice/ifcsheet';
import { ToolErrorCode, ToolExecutionError } from '../errors.js';
import type { SheetSetEntry } from './ifcsheet-store.js';

/** `entry` with its document cut to the book `query` names; a refusal is the sentence the command line says. */
export function bookedEntry(entry: SheetSetEntry, query: string): SheetSetEntry {
  const raw = entry.set.document as unknown as Record<string, unknown>;
  const project = readProjectSet(raw);
  const schedules = (Array.isArray(raw.schedules) ? raw.schedules : []).flatMap((s) => readSchedule(s) ?? []);
  const cut = cutToBook(project.sheets, project.books ?? [], query, { registerFirst: schedules });
  if (!cut.ok) throw new ToolExecutionError({ code: cut.reason === 'unknown' ? ToolErrorCode.INVALID_INPUT : ToolErrorCode.UNSUPPORTED_OPERATION, message: `book: ${cut.message}` });
  const language = readProjectLanguage(raw.language).language ?? 'en';
  return { ...entry, set: { ...entry.set, document: withBookPages({ ...entry.set.document, sheets: cut.sheets }, language) } };
}
