/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Renaming a row of the project drawer: the pencil button and the hint. */
export const wallRenameEn = {
  'wall.project.renameItem': 'Rename {name}',
} as const satisfies Record<string, TranslationValue>;
