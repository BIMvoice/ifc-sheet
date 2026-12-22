/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The two fields of a PDF that say when and as which file it was made (`PdfOptions.created`, `fileId`), for a build
 * that must come out the same twice. They are taken from `SOURCE_DATE_EPOCH` (seconds since 1970, the variable
 * reproducible builds agree on): with it set, `ifcsheet build` states that time as the creation date and an identifier
 * made from it and the set's name, so two runs on one model write the same PDF byte for byte. Without it a PDF states
 * the time it was made and a random identifier, as every PDF does.
 */

import { createHash } from 'node:crypto';

export interface PdfStamps {
  created: Date;
  fileId: string;
}

/** The stamps `epoch` (the text of `SOURCE_DATE_EPOCH`) gives a PDF titled `title`; none when it is absent or not a whole number of seconds. */
export function pdfStampsOf(title: string, epoch: string | undefined): PdfStamps | undefined {
  if (epoch === undefined || !/^\d{1,12}$/.test(epoch.trim())) return undefined;
  const seconds = Number(epoch.trim());
  return { created: new Date(seconds * 1000), fileId: createHash('md5').update(`${seconds}\n${title}`).digest('hex') };
}
