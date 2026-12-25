/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

export const annotateRegisterEn = {
  'wall.annotateRegister.add': 'Add the drawing register, a list of every sheet',
  'wall.annotateRegister.already': 'The set already has its drawing register: {number}.',
} as const satisfies Record<string, TranslationValue>;
