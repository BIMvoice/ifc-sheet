/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for a running issue (`issue-progress.en.ts`). Term choices: `../ro-glossary.md`. */
export const issueProgressRo = {
  'issue.progress.sheet': 'Se desenează planșa {place} din {total} ({number})…',
  'issue.progress.files': 'Se scriu fișierele…',
  'issue.cancel': 'Anulează',
  'issue.msg.cancelled': 'Emiterea a fost anulată. Nu s-a emis nimic și nu s-a înregistrat nimic.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
