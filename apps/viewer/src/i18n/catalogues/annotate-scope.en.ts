/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What Annotate runs on (#989): this drawing, this sheet, chosen drawings, or the whole set. */
export const annotateScopeEn = {
  'wall.annotateScope.legend': 'Annotate',
  'wall.annotateScope.drawing': 'This drawing',
  'wall.annotateScope.sheet': 'This sheet',
  'wall.annotateScope.chosen': 'Chosen drawings',
  'wall.annotateScope.set': 'The whole set',
  'wall.annotateScope.loose': 'Not on a sheet',
  'wall.annotateScope.noneChosen': 'Tick at least one drawing.',
  'wall.annotateScope.count': {
    one: 'Will annotate {count} drawing.',
    other: 'Will annotate {count} drawings.',
  },
  'wall.annotateScope.run.drawing': 'Annotate this drawing',
  'wall.annotateScope.run.sheet': 'Annotate this sheet',
  'wall.annotateScope.run.chosen': 'Annotate the chosen drawings',
} as const satisfies Record<string, TranslationValue>;
