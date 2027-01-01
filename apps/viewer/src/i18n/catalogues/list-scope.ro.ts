/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the classes a list can cover. Term choices: `../ro-glossary.md`. */
export const listScopeRo = {
  'lists.scope.IfcWall': 'Pereți',
  'lists.scope.IfcWallStandardCase': 'Pereți (IfcWallStandardCase)',
  'lists.scope.IfcDoor': 'Uși',
  'lists.scope.IfcWindow': 'Ferestre',
  'lists.scope.IfcSlab': 'Plăci',
  'lists.scope.IfcColumn': 'Stâlpi',
  'lists.scope.IfcBeam': 'Grinzi',
  'lists.scope.IfcStair': 'Scări',
  'lists.scope.IfcRamp': 'Rampe',
  'lists.scope.IfcRoof': 'Acoperișuri',
  'lists.scope.IfcCovering': 'Finisaje',
  'lists.scope.IfcCurtainWall': 'Pereți cortină',
  'lists.scope.IfcRailing': 'Balustrade',
  'lists.scope.IfcSpace': 'Încăperi',
  'lists.scope.IfcSpatialZone': 'Zone spațiale',
  'lists.scope.IfcZone': 'Zone',
  'lists.scope.IfcSystem': 'Sisteme',
  'lists.scope.IfcDistributionSystem': 'Sisteme de distribuție',
  'lists.scope.IfcBuildingStorey': 'Niveluri',
  'lists.scope.IfcDistributionElement': 'Distribuție de instalații',
  'lists.scope.IfcFlowTerminal': 'Terminale de instalații',
  'lists.scope.IfcFlowSegment': 'Segmente de instalații',
  'lists.scope.IfcFlowFitting': 'Fitinguri de instalații',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
