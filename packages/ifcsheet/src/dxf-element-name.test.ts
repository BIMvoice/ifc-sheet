/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * By element, every IfcBuildingElementProxy went on one X-ELEM layer, whatever it was. A class that does not say what the thing is now
 * splits by what the element is called (`dxf-element-name.ts`): its type's Name, else its ObjectType, else its Name, as a layer name's
 * part that a CAD program takes. Read here from a small model, through the pens a sheet makes, to the layers of its DXF.
 */

import { describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import { dxfLayers, dxfText } from './__fixtures__/dxf-text.js';
import { resolveCadLayer } from './cad-layers.js';
import type { ProjectDocument, ProjectSheet } from './document.js';
import { elementLayerKey, elementLayerKeyReader, LAYER_KEY_MAX, splitsByName } from './dxf-element-name.js';
import { elementLayerRules, GENERIC_LAYER } from './dxf-export-options.js';
import { openModel } from './headless.js';
import { sheetGraphic } from './sheet-graphic.js';
import { PEN_TABLE } from './view-style.js';

const HEAD = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('proxies'),'2;1');\nFILE_NAME('p.ifc','2026-12-22T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n`;
const model = HEAD + `#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('0000000000000000000001',$,'P',$,$,$,$,$,#2);
#6=IFCBUILDINGSTOREY('0000000000000000000004',$,'Ground',$,$,$,$,$,.ELEMENT.,0.);
#11=IFCBUILDINGELEMENTPROXY('00000000000000000000X1',$,'Bollard:345123',$,'Street furniture',$,$,$,.NOTDEFINED.);
#12=IFCBUILDINGELEMENTPROXY('00000000000000000000X2',$,'Bench 3',$,'Park bench',$,$,$,.NOTDEFINED.);
#13=IFCBUILDINGELEMENTPROXY('00000000000000000000X3',$,'Planter-12',$,$,$,$,$,.NOTDEFINED.);
#14=IFCBUILDINGELEMENTPROXY('00000000000000000000X4',$,$,$,$,$,$,$,.NOTDEFINED.);
#15=IFCBUILDINGELEMENTPROXY('00000000000000000000X5',$,'Planter-13',$,$,$,$,$,.NOTDEFINED.);
#16=IFCWALL('00000000000000000000W1',$,'Wall-1',$,$,$,$,$,.NOTDEFINED.);
#30=IFCBUILDINGELEMENTPROXYTYPE('00000000000000000000T1',$,'Bollard 120 / steel',$,$,$,$,$,$,.NOTDEFINED.);
#31=IFCRELDEFINESBYTYPE('0000000000000000000031',$,$,$,(#11),#30);
#40=IFCRELCONTAINEDINSPATIALSTRUCTURE('0000000000000000000040',$,$,$,(#11,#12,#13,#14,#15,#16),#6);
ENDSEC;\nEND-ISO-10303-21;\n`;

describe('what an element is called, as its layer\'s part (`elementLayerKey`)', () => {
  it('takes the type\'s name, else the ObjectType, else the Name without its instance number', () => {
    expect(elementLayerKey({ typeName: 'Bollard 120', objectType: 'Street furniture', name: 'Bollard:1' })).toBe('BOLLARD-120');
    expect(elementLayerKey({ objectType: 'Street furniture', name: 'Bollard:1' })).toBe('STREET-FURNITURE');
    expect(elementLayerKey({ name: 'Bollard:345123' })).toBe('BOLLARD');
    expect(elementLayerKey({ name: 'Bench 3' })).toBe('BENCH');
    // Only a number after a separator is an instance number: a size is part of the name, and a name that is a number stays.
    expect(elementLayerKey({ name: 'Table 900x600' })).toBe('TABLE-900X600');
    expect(elementLayerKey({ name: '4711' })).toBe('4711');
    expect(elementLayerKey({})).toBeUndefined();
    expect(elementLayerKey({ typeName: '', objectType: null, name: ' - ' })).toBeUndefined();
  });

  it('passes over a value that says nothing', () => {
    expect(elementLayerKey({ typeName: 'NOTDEFINED', objectType: 'UserDefined', name: 'Kerb' })).toBe('KERB');
  });

  it('is a layer name\'s part a CAD program takes: ASCII letters, digits and single dashes, diacritics folded', () => {
    expect(elementLayerKey({ typeName: 'Stâlp iluminat – tip A' })).toBe('STALP-ILUMINAT-TIP-A');
    expect(elementLayerKey({ typeName: '<Lamp/post> "x"; =a*b?' })).toBe('LAMP-POST-X-A-B');
    for (const raw of ['Stâlp iluminat – tip A', '  a  b  ', 'M_Table:900x600', 'Ж']) {
      const key = elementLayerKey({ typeName: raw });
      if (key !== undefined) expect(key).toMatch(/^[A-Z0-9]+(-[A-Z0-9]+)*$/);
    }
    expect(elementLayerKey({ typeName: 'Ж' })).toBeUndefined();
  });

  it('is bounded, and two long names that begin alike stay two keys, the same every time', () => {
    const a = elementLayerKey({ typeName: 'Precast concrete stair landing unit type A' });
    const b = elementLayerKey({ typeName: 'Precast concrete stair landing unit type B' });
    expect(a).toBe('PRECAST-CONCRETE-ST-4DDB');
    expect(b).toBe('PRECAST-CONCRETE-ST-4F6E');
    expect(a).toHaveLength(LAYER_KEY_MAX);
    expect(elementLayerKey({ typeName: 'Precast concrete stair landing unit type A' })).toBe(a);
    // A name of exactly the bound is kept whole.
    expect(elementLayerKey({ typeName: 'ABCDEFGHIJKLMNOPQRSTUVWX' })).toBe('ABCDEFGHIJKLMNOPQRSTUVWX');
  });
});

describe('by element, the layer of a class that does not say what the thing is', () => {
  const rules = elementLayerRules();
  const layerOf = (ifcClass: string, nameKey: string | undefined, source = 'SEEN') => resolveCadLayer(rules, { source, ifcClass, ...(nameKey ? { nameKey } : {}) })?.name;

  it('is X-ELEM-<KEY>, its hidden lines on X-ELEM-<KEY>-HIDD; with no name, X-ELEM as before', () => {
    expect(layerOf('IfcBuildingElementProxy', 'BOLLARD')).toBe('X-ELEM-BOLLARD');
    expect(layerOf('IfcBuildingElementProxy', 'BOLLARD', 'CUT')).toBe('X-ELEM-BOLLARD');
    expect(layerOf('IfcBuildingElementProxy', 'BOLLARD', 'HIDDEN')).toBe('X-ELEM-BOLLARD-HIDD');
    expect(layerOf('IfcFlowTerminal', 'WASHBASIN')).toBe('X-ELEM-WASHBASIN');
    expect(layerOf('IfcBuildingElementProxy', undefined)).toBe(GENERIC_LAYER);
    expect(layerOf('IfcBuildingElementProxy', undefined, 'HIDDEN')).toBe(`${GENERIC_LAYER}-HIDD`);
  });

  it('leaves a class that says what it is on its own layer, whatever the element is called', () => {
    expect(layerOf('IfcDoor', 'BOLLARD')).toBe('A-DOOR');
    expect(layerOf('IfcSlab', 'BOLLARD', 'HIDDEN')).toBe('A-FLOR-HIDD');
    expect(splitsByName('IfcWall')).toBe(false);
    expect(splitsByName('IFCBUILDINGELEMENTPROXY')).toBe(true);
    expect(splitsByName(undefined)).toBe(false);
  });
});

describe('a sheet by element, of a model with proxies: each on the layer of what it is called', () => {
  type P = { x: number; y: number };
  const edge = (entityId: number, ifcType: string, y: number): DrawingLine => ({ line: { start: { x: 0, y } as P, end: { x: 2, y } as P }, category: 'cut', visibility: 'visible', entityId, ifcType, modelIndex: 0, depth: 0 } as DrawingLine);
  const proxies = [11, 12, 13, 14, 15];
  const drawing = { cutPolygons: [], lines: [...proxies.map((id, i) => edge(id, 'IfcBuildingElementProxy', i * 0.5)), edge(16, 'IfcWall', 3)], bounds: { min: { x: -1, y: -1 }, max: { x: 3, y: 4 } }, config: { plane: { axis: 'y', position: 0, flipped: false } } } as unknown as Drawing2D;
  const doc = { views: [{ id: 'v', kind: 'section', name: 'S', scale: 50 }], sheets: [], viewTemplates: [] } as unknown as ProjectDocument;
  const sheet = { id: 's', number: 'A-1', name: 'S', paper: 'A3', orientation: 'landscape', viewports: [{ viewId: 'v', x: 100, y: 100, scale: 50 }] } as unknown as ProjectSheet;
  const open = () => openModel(new TextEncoder().encode(model), { geometry: false });
  const layersWith = (layerKeyOf: ((id: number) => string | undefined) | undefined, layers: 'pen' | 'element' = 'element') => {
    const g = sheetGraphic(sheet, doc, new Map([['v', drawing]]), null, new Map(), undefined, undefined, PEN_TABLE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, { byElement: layers === 'element', ...(layerKeyOf ? { layerKeyOf } : {}) });
    return { pens: g.pens, layers: dxfLayers(dxfText(g, { layers })) };
  };

  it('reads the key from the model: the type\'s name, the ObjectType, the Name, or none', async () => {
    const { dataStore } = await open();
    const keyOf = elementLayerKeyReader(dataStore);
    expect(keyOf(11), 'its type is called Bollard 120 / steel').toBe('BOLLARD-120-STEEL');
    expect(keyOf(12), 'no type: its ObjectType').toBe('PARK-BENCH');
    expect(keyOf(13), 'neither: its Name, without the instance number').toBe('PLANTER');
    expect(keyOf(15)).toBe('PLANTER');
    expect(keyOf(14), 'nothing names it').toBeUndefined();
    expect(elementLayerKeyReader(dataStore)).toBe(keyOf);
  });

  it('writes each proxy on X-ELEM-<KEY>, copies of one thing together, the unnamed one on X-ELEM, the wall on its own', async () => {
    const { dataStore } = await open();
    const { pens, layers } = layersWith(elementLayerKeyReader(dataStore));
    expect(layers.filter((l) => l.startsWith(GENERIC_LAYER))).toEqual(['X-ELEM', 'X-ELEM-BOLLARD-120-STEEL', 'X-ELEM-PARK-BENCH', 'X-ELEM-PLANTER']);
    expect(layers).toContain('A-WALL');
    // The two planters share a pen; the wall's pen carries no name, though the model names the wall.
    const cut = pens.filter((p) => p.layer === 'CUT');
    expect(cut.map((p) => p.nameKey ?? '').sort()).toEqual(['', '', 'BOLLARD-120-STEEL', 'PARK-BENCH', 'PLANTER']);
    expect(cut.find((p) => p.nameKey === 'PLANTER')?.runs).toHaveLength(2);
    expect(cut.find((p) => p.ifcType === 'IfcWall')?.nameKey).toBeUndefined();
  });

  it('without the names, every proxy is on X-ELEM as before; by pen, on CUT', async () => {
    expect(layersWith(undefined).layers.filter((l) => l.startsWith(GENERIC_LAYER))).toEqual(['X-ELEM']);
    const { dataStore } = await open();
    const byPen = layersWith(elementLayerKeyReader(dataStore), 'pen');
    expect(byPen.layers.some((l) => l.startsWith('X-'))).toBe(false);
    expect(byPen.layers).toContain('CUT');
    expect(byPen.pens.every((p) => p.nameKey === undefined && p.ifcType === undefined)).toBe(true);
  });
});
