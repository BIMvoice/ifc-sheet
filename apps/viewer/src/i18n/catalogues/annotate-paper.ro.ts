/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

export const annotatePaperRo = {
  'wall.annotatePaper.larger': '{sheets}: acum pe {to} în loc de {from}, ca să încapă adnotarea. Scara rămâne aceeași.',
  'wall.annotatePaper.next': '{sheet}: desenele care nu încăpeau cu adnotarea sunt acum pe {next}. Formatul și scara rămân aceleași.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
