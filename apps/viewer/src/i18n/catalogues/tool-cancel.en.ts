/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Cancel beside Done under a running tool: the visible Esc (UX principles, "No modes you can get stuck in"). */
export const toolCancelEn = {
  'drafting.cancelTool': 'Cancel',
} as const satisfies Record<string, TranslationValue>;
