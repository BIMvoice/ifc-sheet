/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Ce spune pagina de start despre lucrul salvat automat în acest browser la o vizită anterioară. */
export const keptWorkRo = {
  'keptWork.title': 'Lucrul dumneavoastră de mai înainte este păstrat în acest browser.',
  'keptWork.body': 'Deschideți din nou același fișier IFC, iar planșele lui revin așa cum le-ați lăsat.',
  'keptWork.recent': 'Deschise aici mai înainte: {names}',
} as const satisfies Record<string, TranslationValue>;
