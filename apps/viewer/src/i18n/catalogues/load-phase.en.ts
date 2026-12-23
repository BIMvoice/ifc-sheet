/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What opening a model is doing, as the loading card says it (`lib/load-phase-label.ts` maps the loader's own words to these). */
export const loadPhaseEn = {
  'loadPhase.loadingFile': 'Loading file',
  'loadPhase.checkingCache': 'Checking cache',
  'loadPhase.startingGeometry': 'Starting geometry streaming',
  'loadPhase.processingGeometry': 'Processing geometry',
  'loadPhase.processingMeshes': { one: 'Processing geometry ({count} mesh)', other: 'Processing geometry ({count} meshes)' },
  'loadPhase.renderingMeshes': { one: 'Rendering geometry ({count} mesh)', other: 'Rendering geometry ({count} meshes)' },
  'loadPhase.aligning': 'Aligning georeferenced model',
  'loadPhase.parsing': 'Parsing {format}',
  'loadPhase.streaming': 'Streaming {format}',
  'loadPhase.complete': 'Complete',
  'loadPhase.cancelled': 'Cancelled',
} as const satisfies Record<string, TranslationValue>;
