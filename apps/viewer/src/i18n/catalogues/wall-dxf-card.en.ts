/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The DXF card of a stepped-into sheet (#1055): the options of the export, then the export. */
export const wallDxfCardEn = {
  'wall.dxf.title': 'DXF export',
  'wall.dxf.hint': 'Choose the layers and units of the file for sheet {number}, then export.',
  'wall.dxf.export': 'Export DXF',
} as const satisfies Record<string, TranslationValue>;
