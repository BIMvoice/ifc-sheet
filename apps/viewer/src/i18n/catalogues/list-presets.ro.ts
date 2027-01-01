/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the lists the app brings along. Term choices: `../ro-glossary.md`. */
export const listPresetsRo = {
  'lists.preset.wallSchedule.name': 'Tabel de pereți',
  'lists.preset.wallSchedule.description': 'Toți pereții, cu proprietățile comune și cantitățile de bază',
  'lists.preset.doorSchedule.name': 'Tabel de uși',
  'lists.preset.doorSchedule.description': 'Toate ușile, cu dimensiuni',
  'lists.preset.windowSchedule.name': 'Tabel de ferestre',
  'lists.preset.windowSchedule.description': 'Toate ferestrele, cu dimensiuni',
  'lists.preset.spaceAreas.name': 'Ariile încăperilor',
  'lists.preset.spaceAreas.description': 'Toate încăperile, cu arii și volume',
  'lists.preset.zonesSystems.name': 'Zone și sisteme',
  'lists.preset.zonesSystems.description': 'Toate zonele spațiale, zonele și sistemele, cu denumirile lor',
  'lists.preset.allElements.name': 'Toate elementele',
  'lists.preset.allElements.description': 'Privire de ansamblu asupra elementelor clădirii',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
