/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The face's line that says an export is done, with the files' names (`SavedFileLine`). */
export const savedFileLineEn = {
  'savedFile.line': { one: 'Saved {files}', other: 'Saved {count} files: {files}' },
} as const satisfies Record<string, TranslationValue>;
