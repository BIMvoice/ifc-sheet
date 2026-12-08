/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What `locales/ro.test.ts` requires Romanian for in the ISO 7200 title block: every key of its English file. */
import { titleBlockIso7200En } from '../catalogues/title-block-iso7200.en';

export const keys: readonly string[] = Object.keys(titleBlockIso7200En);
