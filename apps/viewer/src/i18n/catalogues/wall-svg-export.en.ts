/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The export card of a stepped-into sheet: its bar button, and the SVG beside the DXF. */
export const wallSvgExportEn = {
  'wall.export.open': 'Export',
  'wall.svg.export': 'Export SVG',
  'wall.svg.hint': 'An SVG keeps the sheet as it is drawn, for a web page or an illustration program.',
} as const satisfies Record<string, TranslationValue>;
