/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The storey name beside the figure of a level mark (#979), switched per view. */
export const levelNamesEn = {
  'levelNames.show': 'Storey names on level marks',
  'levelNames.hint': 'Print the name of the storey from the model beside the figure of each level mark of this view that stands at a storey',
} as const satisfies Record<string, TranslationValue>;
