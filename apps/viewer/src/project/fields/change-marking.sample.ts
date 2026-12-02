/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { ProjectDocument } from '../types';

/** A value of `changeMarking` that is not the default (clouds). */
export const sample = {
  changeMarking: 'highlight',
} satisfies Required<Pick<ProjectDocument, 'changeMarking'>>;
