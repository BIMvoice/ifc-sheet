/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for what opening a model is doing. */
export const loadPhaseRo = {
  'loadPhase.loadingFile': 'Se citește fișierul',
  'loadPhase.checkingCache': 'Se caută o copie păstrată',
  'loadPhase.startingGeometry': 'Începe pregătirea geometriei',
  'loadPhase.processingGeometry': 'Se prelucrează geometria',
  'loadPhase.processingMeshes': { one: 'Se prelucrează geometria ({count} corp)', few: 'Se prelucrează geometria ({count} corpuri)', other: 'Se prelucrează geometria ({count} de corpuri)' },
  'loadPhase.renderingMeshes': { one: 'Se afișează geometria ({count} corp)', few: 'Se afișează geometria ({count} corpuri)', other: 'Se afișează geometria ({count} de corpuri)' },
  'loadPhase.aligning': 'Se aliniază modelul georeferențiat',
  'loadPhase.parsing': 'Se citește {format}',
  'loadPhase.streaming': 'Se încarcă {format}',
  'loadPhase.complete': 'Gata',
  'loadPhase.cancelled': 'Anulat',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
