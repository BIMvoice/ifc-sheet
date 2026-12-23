/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { ProjectDocument } from '../types';

/** A value of `sheetStatus` that is not its default (none), for the round trip test (`../project-roundtrip.test.ts`). */
export const sample = {
  sheetStatus: 'For tender',
} satisfies Required<Pick<ProjectDocument, 'sheetStatus'>>;
