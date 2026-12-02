/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What an elevation or section paints on the glass of its windows (#980), and the switch for its opening lines (#965). */
export const windowPanesEn = {
  'wall.pane.title': 'Glass panes',
  'wall.pane.hint': 'The glass of the windows in elevations and sections: blank, a colour, a hatch or both. It goes under the lines, and what lies in front of a window stays in front.',
  'wall.pane.fillOf': 'Pane colour of {category}',
  'wall.pane.hatchOf': 'Pane hatch of {category}',
  'wall.pane.scaleOf': 'Pane hatch scale of {category}',
  'wall.pane.blank': 'Blank',
  'wall.pane.noFill': 'No colour',
  'wall.pane.noHatch': 'No hatch',
  'wall.openingLines': 'Opening lines in elevations and sections',
  'wall.openingLinesHint': 'The lines that show how a door or window opens. Off, a door or window keeps its frame and panels.',
} as const satisfies Record<string, TranslationValue>;
