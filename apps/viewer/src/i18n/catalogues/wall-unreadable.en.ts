/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The Wall's line for a file that is not IFC at all (`WallView`): it could not be read, which is not "no geometry". */
export const wallUnreadableEn = {
  'wall.intro.unreadable': '{name} could not be read: it holds no IFC data. Open an IFC file.',
} as const satisfies Record<string, TranslationValue>;
