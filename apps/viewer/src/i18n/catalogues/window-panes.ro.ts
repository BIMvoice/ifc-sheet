/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `window-panes.en.ts`. Term choices: `../ro-glossary.md`. */
export const windowPanesRo = {
  'wall.pane.title': 'Vitraj',
  'wall.pane.hint': 'Sticla ferestrelor în fațade și secțiuni: goală, o culoare, o hașură sau ambele. Se desenează sub linii, iar ce se află în fața unei ferestre rămâne în față.',
  'wall.pane.fillOf': 'Culoarea vitrajului pentru {category}',
  'wall.pane.hatchOf': 'Hașura vitrajului pentru {category}',
  'wall.pane.scaleOf': 'Scara hașurii vitrajului pentru {category}',
  'wall.pane.blank': 'Goală',
  'wall.pane.noFill': 'Fără culoare',
  'wall.pane.noHatch': 'Fără hașură',
  'wall.openingLines': 'Linii de deschidere în fațade și secțiuni',
  'wall.openingLinesHint': 'Liniile care arată cum se deschide o ușă sau o fereastră. Dezactivate, ușa sau fereastra își păstrează tocul și câmpurile.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
