/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Why Reload the IFC model asks for the file again instead of reading it (#990, `services/reload-source.ts`): one sentence each. */
export const modelReloadSourceEn = {
  'modelReload.ask.unsupported': 'This browser does not let a page read {file} again without asking, so choose it once more.',
  'modelReload.ask.unknown': '{file} was opened without a link back to it on disk, so choose it once; after that one click is enough.',
  'modelReload.ask.denied': 'Access to {file} was not given, so it cannot be read again.',
  'modelReload.ask.gone': '{file} is no longer where it was (moved, renamed or deleted), so choose it again.',
  'modelReload.ask.unreadable': '{file} could not be read again ({reason}), so choose it again.',
  'modelReload.ask.choose': 'Choose the file',
  'modelReload.ask.otherTitle': 'This file is another project',
  'modelReload.ask.otherProject': '{file} on disk is another project than the one loaded, not a newer version of it.',
  'modelReload.ask.loadAnyway': 'Load it anyway',
} as const satisfies Record<string, TranslationValue>;
