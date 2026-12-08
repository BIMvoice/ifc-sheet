/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The "What's New" tab: IfcSheet's own changes by week (`whats-new/data.ts`). The change titles themselves are English text from the pull requests. */
export const whatsNewEn = {
  'whatsNew.title': 'What changed in IfcSheet, by week',
  'whatsNew.guide': 'Open in the user guide',
  'whatsNew.empty': 'No changes are listed yet.',
  'whatsNew.week': 'Week of {date}',
  'whatsNew.count': { one: '{count} change', other: '{count} changes' },
  'whatsNew.category.new': 'New',
  'whatsNew.category.fixed': 'Fixed',
  'whatsNew.category.drawings': 'Drawings',
  'whatsNew.category.engine': 'Engine and command line',
} as const satisfies Record<string, TranslationValue>;
