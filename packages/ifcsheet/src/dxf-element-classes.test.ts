/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 outcome check: by element, the classes the element layer standard had no row for stayed on the pen layers (the second large model, of 6 sheets, kept 71 529
 * entities on SEEN). Every class counted in the ten milestone models now has a layer: one that names its discipline on that discipline's
 * (a footing on S-FNDN), one that does not on the generic X-ELEM, never a guessed one. The StandardCase classes go with their base class.
 */

import { describe, expect, it } from 'vitest';
import { resolveCadLayer } from './cad-layers.js';
import { elementLayerRules, GENERIC_LAYER, NO_ELEMENT_LAYER } from './dxf-export-options.js';

const layerOf = (ifcClass: string, source = 'SEEN') => resolveCadLayer(elementLayerRules(), { source, ifcClass })?.name;

describe('the element layer standard has a layer for every class of the milestone models', () => {
  it.each([
    ['IfcBuildingElementProxy', GENERIC_LAYER], // second large model 301, model A 27
    ['IfcBuildingElementPart', GENERIC_LAYER], // model A 277, model B 10
    ['IfcElementAssembly', GENERIC_LAYER], // model B 1
    ['IfcCivilElement', GENERIC_LAYER], // model B 7
    ['IfcFlowTerminal', GENERIC_LAYER], // second large model 188, model C 16
    ['IfcFlowSegment', GENERIC_LAYER], // model A 60, second large model 3
    ['IfcFlowController', GENERIC_LAYER], // second large model 88 (11 749 lines over the set)
    ['IfcEnergyConversionDevice', GENERIC_LAYER], // model C 8 (3 253 lines)
    ['IfcDistributionElement', GENERIC_LAYER], // model A 13
    ['IfcSite', 'C-TOPO'], // every model's terrain: 4 lines each
    ['IfcPlate', GENERIC_LAYER], // a plate that is no curtain panel (a curtain panel goes on A-GLAZ-CURT: curtain-panel.test.ts)
    ['IfcFooting', 'S-FNDN'], // model C 75, model D 7
    ['IfcTransportElement', 'A-FLOR-EVTR'], // model B 1
  ])('%s goes on %s', (ifcClass, layer) => {
    expect(layerOf(ifcClass)).toBe(layer);
    expect(layerOf(ifcClass, 'CUT')).toBe(layer);
  });

  it.each([
    ['IfcDoorStandardCase', 'A-DOOR'], ['IfcWindowStandardCase', 'A-GLAZ'], ['IfcSlabStandardCase', 'A-FLOR'], ['IfcSlabElementedCase', 'A-FLOR'],
    ['IfcColumnStandardCase', 'A-COLS'], ['IfcBeamStandardCase', 'A-BEAM'], ['IfcMemberStandardCase', 'A-BEAM'], ['IfcPlateStandardCase', GENERIC_LAYER],
    ['IfcWallElementedCase', 'A-WALL'],
  ])('%s goes with its base class, on %s', (ifcClass, layer) => {
    expect(layerOf(ifcClass)).toBe(layer);
  });

  it('a line of no class has a named layer too, never its pen layer (`dxf-plain-layers.test.ts`)', () => {
    expect(layerOf('')).toBe(NO_ELEMENT_LAYER);
  });
});
