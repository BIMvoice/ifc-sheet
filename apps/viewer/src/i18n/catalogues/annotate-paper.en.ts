/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

export const annotatePaperEn = {
  'wall.annotatePaper.larger': '{sheets}: now on {to} instead of {from}, so the annotation fits. The scale stays the same.',
  'wall.annotatePaper.next': '{sheet}: the drawings that did not fit with their annotation are now on {next}. The paper and the scale stay the same.',
} as const satisfies Record<string, TranslationValue>;
