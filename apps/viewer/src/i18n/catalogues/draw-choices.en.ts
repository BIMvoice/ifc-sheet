/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** MIRROR and LINE with AutoCAD mode off: their typed options (E, C) are clicked (the Wall audit, 2026-12-17). */
export const drawChoicesEn = {
  'drawChoices.eraseSource': 'Erase the original',
  'drawChoices.mirrorFirst': 'Click the first point of the mirror line:',
  'drawChoices.mirrorSecond': 'Click the second point of the mirror line:',
  'drawChoices.lineNext': 'Click the next point. Close joins the last point to the first; Done finishes:',
} as const satisfies Record<string, TranslationValue>;
