/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The two fields of a PDF that say when and as which file it was made (`PdfOptions.created`, `fileId`), for a build
 * that must come out the same twice. They are taken from `SOURCE_DATE_EPOCH` (seconds since 1970, the variable
 * reproducible builds agree on): with it set, `ifcsheet build` states that time as the creation date and an identifier
 * made from it and the set's name, and dates the title blocks by it, so two runs on one model write the same PDF byte
 * for byte, on any day and in any time zone. Without it a PDF states the time it was made and a random identifier, as
 * every PDF does.
 */

import { createHash } from 'node:crypto';

export interface PdfStamps {
  created: Date;
  fileId: string;
}

/** The last second of 2037: jsPDF writes a creation date as text only up to that year, and a date past it would be written in local time. */
export const LAST_SOURCE_DATE_EPOCH = 2_145_916_799;

/**
 * The seconds `text` (the value of `SOURCE_DATE_EPOCH`) names, as the reproducible-builds specification defines it: a
 * whole number of seconds since 1970, in digits alone. None when the variable is absent or empty. Anything else (a word,
 * a negative or fractional number, milliseconds, a time past 2037) is not used, and `warn` is told once, so a build
 * asked to be reproducible does not quietly come out with today's time.
 */
export function sourceDateEpoch(text: string | undefined, warn?: (line: string) => void): number | undefined {
  const value = text?.trim() ?? '';
  if (value === '') return undefined;
  const seconds = /^\d{1,10}$/.test(value) ? Number(value) : Number.NaN;
  if (seconds <= LAST_SOURCE_DATE_EPOCH) return seconds;
  warn?.(`ifcsheet: SOURCE_DATE_EPOCH is not a whole number of seconds from 0 to ${LAST_SOURCE_DATE_EPOCH} (the end of 2037); it is ignored, and the PDF states the time it was made.\n`);
  return undefined;
}

/** The stamps `epoch` (the text of `SOURCE_DATE_EPOCH`) gives a PDF titled `title`; none when `sourceDateEpoch` reads no time from it. */
export function pdfStampsOf(title: string, epoch: string | undefined): PdfStamps | undefined {
  const seconds = sourceDateEpoch(epoch);
  if (seconds === undefined) return undefined;
  // md5 for its 32 hexadecimal digits, the length of a PDF identifier: nothing here is kept secret or protected by it.
  return { created: new Date(seconds * 1000), fileId: createHash('md5').update(`${seconds}\n${title}`).digest('hex') };
}
