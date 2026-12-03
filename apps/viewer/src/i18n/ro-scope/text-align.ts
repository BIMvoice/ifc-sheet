/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What `locales/ro.test.ts` requires Romanian for in the alignment of texts (#977): every key of its English file. */
import { textAlignEn } from '../catalogues/text-align.en';

export const keys: readonly string[] = Object.keys(textAlignEn);
