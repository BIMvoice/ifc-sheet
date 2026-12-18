/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** LINESTYLE with AutoCAD mode off: its pens are clicked, not typed (the Wall audit, 2026-12-17). */
export const lineStylePlainEn = {
  'lineStylePlain.prompt': 'Choose a weight, a line type, a colour or any of them, then click lines of the drawing. RESET gives lines their own pen back:',
  'lineStylePlain.reset': 'Click lines to give them their own pen back, or choose a pen to restyle them:',
  'lineStylePlain.colour': 'Colour',
  'lineStylePlain.palette': 'Draw a line of the drawing in another pen',
  'lineStylePlain.cutOutline': 'Cut outlines keep their pen: this tool restyles lines seen beyond the cut. To draw this element\'s cut differently, choose it and open Graphics for this element.',
} as const satisfies Record<string, TranslationValue>;
