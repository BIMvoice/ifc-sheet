/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `whats-new.en.ts`. Term choices: `../ro-glossary.md`. */
export const whatsNewRo = {
  'whatsNew.title': 'Ce s-a schimbat în IfcSheet, pe săptămâni',
  'whatsNew.guide': 'Deschideți în ghidul de utilizare',
  'whatsNew.empty': 'Nu este listată încă nicio schimbare.',
  'whatsNew.week': 'Săptămâna din {date}',
  'whatsNew.count': { one: '{count} schimbare', few: '{count} schimbări', other: '{count} de schimbări' },
  'whatsNew.category.new': 'Nou',
  'whatsNew.category.fixed': 'Reparat',
  'whatsNew.category.drawings': 'Desene',
  'whatsNew.category.engine': 'Motor și linie de comandă',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
