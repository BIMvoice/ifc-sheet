/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `docs-links.en.ts`. Term choices: `../ro-glossary.md`. */
export const docsLinksRo = {
  'docs.menu': 'Ghid de utilizare',
  'docs.start': 'Citiți ghidul de utilizare',
  'docs.footer': 'Ghid de utilizare',
  'docs.aria': 'Deschideți ghidul de utilizare IfcSheet (se deschide într-o filă nouă)',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
