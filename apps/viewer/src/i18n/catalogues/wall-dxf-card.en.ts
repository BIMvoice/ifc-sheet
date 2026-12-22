/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The DXF card of a stepped-into sheet (#1055): the options of the export, then the export. */
export const wallDxfCardEn = {
  'wall.dxf.title': 'Export',
  'wall.dxf.hint': 'Sheet {number} as a DXF for a CAD program, or as an SVG, as it is drawn. The DXF options change only the DXF.',
  'wall.dxf.export': 'Export DXF',
} as const satisfies Record<string, TranslationValue>;
