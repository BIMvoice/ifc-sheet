/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `drawing-menu.en.ts` (#983). */
export const drawingMenuRo = {
  'drafting.menu.label': 'Meniul desenului',
  'drafting.menu.repeat': 'Repetă {tool}',
  'drafting.menu.repeatNone': 'Repetă ultimul instrument',
  'drafting.menu.delete': 'Șterge',
  'drafting.menu.finish': 'Termină',
  'drafting.menu.cancel': 'Anulează',
  'wall.keys.rightClick.label': 'Clic dreapta în timpul desenării',
  'wall.keys.rightClick.finish': 'Termină instrumentul',
  'wall.keys.rightClick.menu': 'Deschide meniul',
  'wall.keys.rightClick.hint': 'Când nu rulează nimic, clic dreapta deschide meniul, cu Repetă pe primul loc. Cât rulează un instrument, îl termină, ca Enter, sau deschide meniul dacă alegi așa.',
  'wall.keys.rightClick.setFinish': 'Clic dreapta în timpul desenării termină acum instrumentul.',
  'wall.keys.rightClick.setMenu': 'Clic dreapta în timpul desenării deschide acum meniul.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
