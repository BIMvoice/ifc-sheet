/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The common classes a list can cover, by their everyday name (`scope-types.ts`); any other class shows its IFC name. */
export const listScopeEn = {
  'lists.scope.IfcWall': 'Walls',
  'lists.scope.IfcWallStandardCase': 'Walls (Standard)',
  'lists.scope.IfcDoor': 'Doors',
  'lists.scope.IfcWindow': 'Windows',
  'lists.scope.IfcSlab': 'Slabs',
  'lists.scope.IfcColumn': 'Columns',
  'lists.scope.IfcBeam': 'Beams',
  'lists.scope.IfcStair': 'Stairs',
  'lists.scope.IfcRamp': 'Ramps',
  'lists.scope.IfcRoof': 'Roofs',
  'lists.scope.IfcCovering': 'Coverings',
  'lists.scope.IfcCurtainWall': 'Curtain Walls',
  'lists.scope.IfcRailing': 'Railings',
  'lists.scope.IfcSpace': 'Spaces',
  'lists.scope.IfcSpatialZone': 'Spatial Zones',
  'lists.scope.IfcZone': 'Zones',
  'lists.scope.IfcSystem': 'Systems',
  'lists.scope.IfcDistributionSystem': 'Distribution Systems',
  'lists.scope.IfcBuildingStorey': 'Storeys',
  'lists.scope.IfcDistributionElement': 'MEP Distribution',
  'lists.scope.IfcFlowTerminal': 'MEP Terminals',
  'lists.scope.IfcFlowSegment': 'MEP Segments',
  'lists.scope.IfcFlowFitting': 'MEP Fittings',
} as const satisfies Record<string, TranslationValue>;
