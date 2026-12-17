/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An IfcPlate is not a curtain panel by definition: its PredefinedType says CURTAIN_PANEL or SHEET, and a steel plate is a SHEET. By
 * element, a plate went on A-GLAZ-CURT whatever it was. Now only a curtain panel does (`curtainPanelIdsOf`): CURTAIN_PANEL by its own or
 * its type's PredefinedType, or aggregated into an IfcCurtainWall; any other plate goes on the generic layer.
 */

import { describe, expect, it } from 'vitest';
import { curtainPanelIdsOf } from './curtain-panel.js';
import { elementLayerRules, elementPens, GENERIC_LAYER } from './dxf-export-options.js';
import { layerAndPens } from './dxf-cad-layers.js';
import { penTags } from './dxf-pen-tags.js';
import { openModel } from './headless.js';

const HEAD = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('plates'),'2;1');\nFILE_NAME('p.ifc','2026-12-17T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n`;
const model = HEAD + `#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('0000000000000000000001',$,'P',$,$,$,$,$,#2);
#6=IFCBUILDINGSTOREY('0000000000000000000004',$,'Ground',$,$,$,$,$,.ELEMENT.,0.);
#10=IFCCURTAINWALL('00000000000000000000C0',$,'Curtain wall',$,$,$,$,$,.NOTDEFINED.);
#11=IFCPLATE('00000000000000000000P1',$,'System Panel',$,$,$,$,$,.NOTDEFINED.);
#12=IFCPLATE('00000000000000000000P2',$,'Panel',$,$,$,$,$,.CURTAIN_PANEL.);
#13=IFCPLATE('00000000000000000000P3',$,'Typed panel',$,$,$,$,$,.NOTDEFINED.);
#14=IFCPLATE('00000000000000000000P4',$,'Steel plate',$,$,$,$,$,.SHEET.);
#15=IFCPLATE('00000000000000000000P5',$,'Plate',$,$,$,$,$,.NOTDEFINED.);
#16=IFCELEMENTASSEMBLY('00000000000000000000A1',$,'Unit',$,$,$,$,$,.NOTDEFINED.,.NOTDEFINED.);
#17=IFCPLATE('00000000000000000000P6',$,'Unit panel',$,$,$,$,$,.NOTDEFINED.);
#20=IFCRELAGGREGATES('0000000000000000000020',$,$,$,#10,(#11,#16));
#21=IFCRELAGGREGATES('0000000000000000000021',$,$,$,#16,(#17));
#30=IFCPLATETYPE('00000000000000000000T1',$,'Panel type',$,$,$,$,$,$,.CURTAIN_PANEL.);
#31=IFCRELDEFINESBYTYPE('0000000000000000000031',$,$,$,(#13),#30);
#40=IFCRELCONTAINEDINSPATIALSTRUCTURE('0000000000000000000040',$,$,$,(#10,#12,#13,#14,#15),#6);
ENDSEC;\nEND-ISO-10303-21;\n`;

describe('a plate is a curtain panel only when it says so or sits in a curtain wall', () => {
  it('by its own or its type\'s CURTAIN_PANEL, or aggregated into a curtain wall at any depth; not a SHEET, not a loose plate', async () => {
    const { dataStore } = await openModel(new TextEncoder().encode(model), { geometry: false });
    const panels = curtainPanelIdsOf(dataStore);
    expect(panels.has(11), 'a NOTDEFINED plate aggregated into the curtain wall').toBe(true);
    expect(panels.has(12), 'its own PredefinedType CURTAIN_PANEL').toBe(true);
    expect(panels.has(13), 'its type\'s PredefinedType CURTAIN_PANEL').toBe(true);
    expect(panels.has(17), 'in an assembly that is part of the curtain wall').toBe(true);
    expect(panels.has(14), 'a steel plate, SHEET').toBe(false);
    expect(panels.has(15), 'a plate that states nothing and sits in no curtain wall').toBe(false);
    expect(panels.has(10), 'the curtain wall itself is not a plate').toBe(false);
  });
});

describe('by element, the DXF layer of a plate', () => {
  const rules = elementLayerRules();
  /** The layer a line of `entityId` is written on, from the tags its pen carries to the DXF writer's reading of them. */
  const layerOfLine = (ifcType: string, entityId: number, panels: ReadonlySet<number>) => {
    const { tags } = elementPens({ byElement: true, curtainPanelOf: (id) => panels.has(id) }, undefined);
    const html = penTags('SEEN', 0.25, false, '#000000', tags({ ifcType, entityId })) as Record<string, string | undefined>;
    return layerAndPens(rules, (name) => html[`data-dxf-${name}`], 'SEEN', '#000000').name;
  };

  it('is A-GLAZ-CURT for a curtain panel and the generic layer for any other plate', () => {
    const panels = new Set([11]);
    expect(layerOfLine('IfcPlate', 11, panels)).toBe('A-GLAZ-CURT');
    expect(layerOfLine('IfcPlateStandardCase', 11, panels)).toBe('A-GLAZ-CURT');
    expect(layerOfLine('IfcPlate', 14, panels)).toBe(GENERIC_LAYER);
    expect(layerOfLine('IfcPlateStandardCase', 14, panels)).toBe(GENERIC_LAYER);
  });

  it('leaves every other class where it was: the curtain wall itself, a wall, a door', () => {
    const panels = new Set([10, 20, 30]);
    expect(layerOfLine('IfcCurtainWall', 10, panels)).toBe('A-GLAZ-CURT');
    expect(layerOfLine('IfcWall', 20, panels)).toBe('A-WALL');
    expect(layerOfLine('IfcDoor', 30, panels)).toBe('A-DOOR');
  });
});
