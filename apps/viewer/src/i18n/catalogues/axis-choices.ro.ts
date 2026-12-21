/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

export const axisChoicesRo = {
  'axisChoices.startPrompt': 'Clic unde începe axa {label}',
  'axisChoices.endPrompt': 'Clic unde se termină axa {label}; Enter o anulează',
  'axisChoices.label': 'Eticheta…',
  'axisChoices.size': 'Mărimea bulei…',
  'axisChoices.circle': 'Cerc',
  'axisChoices.square': 'Pătrat',
  'axisChoices.both': 'La ambele capete',
  'axisChoices.atStart': 'La început',
  'axisChoices.atEnd': 'La sfârșit',
  'axisChoices.none': 'Fără bulă',
  'axisChoices.dashdot': 'Linie-punct',
  'axisChoices.dashed': 'Întreruptă',
  'axisChoices.dotted': 'Punctată',
  'axisChoices.continuous': 'Continuă',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
