/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The links to the user guide at /docs/, in the help menu, on the start page and under the face. */
export const docsLinksEn = {
  'docs.menu': 'User guide',
  'docs.start': 'Read the user guide',
  'docs.footer': 'User guide',
  'docs.aria': 'Open the IfcSheet user guide (opens in a new tab)',
} as const satisfies Record<string, TranslationValue>;
