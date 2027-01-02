/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The automatic dimensions measured again after a new version of the model was loaded (`whatchanged/renew-dimensions.ts`). */
export const renewedDimensionsEn = {
  'renewedDimensions.done': {
    one: '{count} automatic dimension no longer matched the model; measured on it now in its place: {added}, on: {views}.',
    other: '{count} automatic dimensions no longer matched the model; {added} measured on it now take their place, on: {views}.',
  },
  'renewedDimensions.unread': 'The drawing of {views} did not come, so its dimensions were not checked against the new model. Run WHATCHANGED again when it shows.',
} as const satisfies Record<string, TranslationValue>;
