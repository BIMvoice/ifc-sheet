/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What `locales/ro.test.ts` requires Romanian for in texts that wrap (#978): every key of its English file. */
import { textWrapEn } from '../catalogues/text-wrap.en';

export const keys: readonly string[] = Object.keys(textWrapEn);
