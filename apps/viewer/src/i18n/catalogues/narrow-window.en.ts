/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What IfcSheet says in a window too narrow for its sheets (a phone, or a window dragged narrow). */
export const narrowWindowEn = {
  'narrowWindow.title': 'IfcSheet needs a wider window',
  'narrowWindow.body': 'The drawing set, its sheets and the exports need more width than this window has. Widen the window, or turn the device on its side, and IfcSheet comes back.',
  'narrowWindow.kept': 'Nothing is lost: your sheets are as you left them.',
  'narrowWindow.show3d': 'Show the 3D model instead',
  'narrowWindow.phoneLine': 'Drawings need a wider screen. Here you can view the model in 3D.',
  'narrowWindow.phoneLineDismiss': 'Hide this line',
} as const satisfies Record<string, TranslationValue>;
