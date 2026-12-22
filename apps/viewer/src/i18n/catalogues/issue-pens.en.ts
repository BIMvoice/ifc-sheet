/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What an issue says of a sheet whose lines were never ready to print (the pens worker, `issue/capture.ts`): the sheet is left out rather than printed without them. */
export const issuePensEn = {
  'issue.msg.pensNotDrawn': 'Sheet {number} was not drawn: the lines of one of its views were not ready in time. Issue the set again.',
} as const satisfies Record<string, TranslationValue>;
