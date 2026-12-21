/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The step DIMALL, TAGALL and LEVELALL show before they place anything (`drafting/commands/place-all.ts`). */

import type { TranslationValue } from '../types';

export const placeAllEn = {
  'placeAll.prompt': {
    one: '{count} to add, shown faintly: Enter or a click places it, Esc adds nothing',
    other: '{count} to add, shown faintly: Enter or a click places them, Esc adds nothing',
  },
} as const satisfies Record<string, TranslationValue>;
