/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { TranslationValue } from '../types';

/** A running issue: which sheet is being drawn, the files being written, and stopping it. */
export const issueProgressEn = {
  'issue.progress.sheet': 'Drawing sheet {place} of {total} ({number})…',
  'issue.progress.files': 'Writing the files…',
  'issue.cancel': 'Cancel',
  'issue.msg.cancelled': 'The issue was cancelled. Nothing was issued and nothing was recorded.',
} as const satisfies Record<string, TranslationValue>;
