/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Ce spune IfcSheet într-o fereastră prea îngustă pentru planșele sale (un telefon sau o fereastră îngustată). */
export const narrowWindowRo = {
  'narrowWindow.title': 'IfcSheet are nevoie de o fereastră mai lată',
  'narrowWindow.body': 'Setul de planșe, planșele și exporturile au nevoie de mai multă lățime decât are această fereastră. Lățiți fereastra sau întoarceți dispozitivul pe lățime, iar IfcSheet revine.',
  'narrowWindow.kept': 'Nimic nu s-a pierdut: planșele sunt așa cum le-ați lăsat.',
  'narrowWindow.show3d': 'Arată în schimb modelul 3D',
  'narrowWindow.phoneLine': 'Desenele au nevoie de un ecran mai lat. Aici puteți vedea modelul în 3D.',
  'narrowWindow.phoneLineDismiss': 'Ascunde acest rând',
} as const satisfies Record<string, TranslationValue>;
