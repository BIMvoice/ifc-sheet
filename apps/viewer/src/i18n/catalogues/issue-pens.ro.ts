/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `issue-pens.en.ts`. Term choices: `../ro-glossary.md`. */
export const issuePensRo = {
  'issue.msg.pensNotDrawn': 'Planșa {number} nu a fost desenată: liniile uneia dintre vederile ei nu au fost gata la timp. Emite setul din nou.',
  'printPreview.pensWaiting': 'Se desenează liniile planșei…',
  'printPreview.pensNotReady': 'Planșa nu este afișată: liniile uneia dintre vederile ei nu sunt încă gata. Închide previzualizarea și deschide-o din nou peste câteva clipe.',
  'sheets.pensNotReady': 'Planșa nu a fost exportată: liniile uneia dintre vederile ei nu sunt încă gata. Încearcă din nou peste câteva clipe.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
