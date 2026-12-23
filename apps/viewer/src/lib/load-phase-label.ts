/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The loader's progress says what it is doing in English words of its own (`useIfcLoader`, `useIfcFederation`, the ingest paths):
 * analytics and tests read them, so they stay. The loading card shows them in the reader's language through this. Words this does
 * not know are shown as they are.
 */

import type { TranslationKey, TranslationParameters } from '@/i18n';

type Translate = (key: TranslationKey, params?: TranslationParameters) => string;

const FIXED: Readonly<Record<string, TranslationKey>> = {
  'Loading file': 'loadPhase.loadingFile',
  'Checking cache': 'loadPhase.checkingCache',
  'Starting geometry streaming': 'loadPhase.startingGeometry',
  'Processing geometry': 'loadPhase.processingGeometry',
  'Aligning georeferenced model': 'loadPhase.aligning',
  Complete: 'loadPhase.complete',
  'Streaming complete': 'loadPhase.complete',
  Cancelled: 'loadPhase.cancelled',
};
const FORMATS: Readonly<Record<string, string>> = { 'federated IFCX': 'IFCX', 'IFCX (client-side)': 'IFCX', 'LandXML TIN surfaces': 'LandXML' };

export function loadPhaseLabel(phase: string, t: Translate): string {
  if (Object.hasOwn(FIXED, phase)) return t(FIXED[phase]);
  const meshes = /^(Processing|Rendering) geometry \((\d+) mesh(?:es)?\)$/.exec(phase);
  if (meshes) return t(meshes[1] === 'Rendering' ? 'loadPhase.renderingMeshes' : 'loadPhase.processingMeshes', { count: Number(meshes[2]) });
  const format = /^(Parsing|Streaming) (.+)$/.exec(phase);
  if (format) return t(format[1] === 'Parsing' ? 'loadPhase.parsing' : 'loadPhase.streaming', { format: FORMATS[format[2]] ?? format[2] });
  // The IFCX reader names its own steps (`IFCX parse`, `IFCX geometry`).
  if (/^IFCX [a-z]+$/.test(phase)) return t('loadPhase.parsing', { format: 'IFCX' });
  return phase;
}
