/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `annotate-scope.en.ts` (#989). Term choices: `../ro-glossary.md`. */
export const annotateScopeRo = {
  'wall.annotateScope.legend': 'Adnotare',
  'wall.annotateScope.drawing': 'Acest desen',
  'wall.annotateScope.sheet': 'Această planșă',
  'wall.annotateScope.chosen': 'Desenele alese',
  'wall.annotateScope.set': 'Tot setul',
  'wall.annotateScope.loose': 'Fără planșă',
  'wall.annotateScope.noneChosen': 'Bifați cel puțin un desen.',
  'wall.annotateScope.count': {
    one: 'Se adnotează un desen.',
    few: 'Se adnotează {count} desene.',
    other: 'Se adnotează {count} de desene.',
  },
  'wall.annotateScope.run.drawing': 'Adnotați acest desen',
  'wall.annotateScope.run.sheet': 'Adnotați această planșă',
  'wall.annotateScope.run.chosen': 'Adnotați desenele alese',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
