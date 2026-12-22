/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What an issue, or an export of the sheet on screen, says of a sheet whose lines were never ready (the pens worker, `issue/capture.ts`, `pens-on-paper.ts`): it is left out rather than written without them. */
export const issuePensEn = {
  'issue.msg.pensNotDrawn': 'Sheet {number} was not drawn: the lines of one of its views were not ready in time. Issue the set again.',
  'sheets.pensNotReady': 'The sheet was not exported: the lines of one of its views are not ready yet. Try again in a moment.',
} as const satisfies Record<string, TranslationValue>;
