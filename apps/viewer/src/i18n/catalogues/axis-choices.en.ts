/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** AXIS with AutoCAD mode off: its step in plain words, and its options as buttons (`drafting/commands/axis.ts`). */

import type { TranslationValue } from '../types';

export const axisChoicesEn = {
  'axisChoices.startPrompt': 'Click where axis {label} starts',
  'axisChoices.endPrompt': 'Click where axis {label} ends; Enter drops it',
  'axisChoices.label': 'Label…',
  'axisChoices.size': 'Bubble size…',
  'axisChoices.circle': 'Circle',
  'axisChoices.square': 'Square',
  'axisChoices.both': 'Both ends',
  'axisChoices.atStart': 'Start',
  'axisChoices.atEnd': 'End',
  'axisChoices.none': 'No bubble',
  'axisChoices.dashdot': 'Dash-dot',
  'axisChoices.dashed': 'Dashed',
  'axisChoices.dotted': 'Dotted',
  'axisChoices.continuous': 'Continuous',
} as const satisfies Record<string, TranslationValue>;
