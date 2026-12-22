/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rest of CAD-ready DXF (ROADMAP, milestone 2): by element, every IfcBuildingElementProxy was on the one layer X-ELEM, so an office
 * could not switch off the furniture a model holds as proxies. Each is now on X-ELEM-<what it is>: its type's Name, else its ObjectType,
 * else its Name, written as one field of a layer name, at most `SUBLAYER_CAP` of them a model. And what has no element is never on an
 * element's layer (a symbol no class names went on the doors' A-DOOR-SYMB) and never on layer 0: a line or a cut face keeps its pen
 * layer, the rest is on the layer named for what it is (`dxf-unowned-layers.test.ts`).
 * Read on `__fixtures__/proxy-layers.ifc`; the files `ifcsheet build --dxf` writes from it are in `dxf-proxy-layers.test.ts`.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { IfcDataStore } from '@ifc-lite/parser';
import type { CadLayerRule } from './cad-layers.js';
import { DEFAULT_DRAFT_LAYER } from './default-draft-layer.js';
import { dxfLayers, dxfText } from './__fixtures__/dxf-text.js';
import { layerAndPens } from './dxf-cad-layers.js';
import { dxfSheetOptionsOf, elementSublayersOf, keptSublayers, RESERVED_SUBLAYERS, SUBLAYER_CAP, SUBLAYER_NAME_MAX, sublayerName } from './dxf-element-sublayers.js';
import { elementLayerRules, elementPens, GENERIC_LAYER } from './dxf-export-options.js';
import { layerTags, lineTags, penTags, type DxfTags } from './dxf-pen-tags.js';
import { openModel } from './headless.js';
import type { SheetGraphic } from './sheet-graphic.js';

const FIXTURE = fileURLToPath(new URL('./__fixtures__/proxy-layers.ifc', import.meta.url));

/** The characters a DXF layer name may not hold. */
const FORBIDDEN = /[<>/\\":;?*|=`]/;

const layerOfTags = (tags: DxfTags, rules: readonly CadLayerRule[] = elementLayerRules()): string =>
  layerAndPens(rules, (n) => tags[`data-dxf-${n}` as keyof DxfTags], tags['data-dxf-layer'] ?? 'SHEET', '#000000').name;

/** The layer an element's line is written on by element, as a sheet's pen names it: the viewport's element tags, the pen's tags, the layer step. */
function layerOf(store: IfcDataStore, id: number, source = 'CUT', rules?: readonly CadLayerRule[]): string {
  const { tags } = elementPens(dxfSheetOptionsOf({ layers: 'element', units: 'paper' }, store), undefined);
  return layerOfTags(penTags(source, 0.25, source === 'HIDDEN', '#000000', tags({ ifcType: store.entities.getTypeName(id), entityId: id })), rules);
}

describe('by element, a proxy is on the generic layer\'s sublayer for what it is', () => {
  let store: IfcDataStore;
  beforeAll(async () => {
    store = (await openModel(new Uint8Array(readFileSync(FIXTURE)), { geometry: false })).dataStore;
  });

  // The express ids are the fixture's.
  it.each([
    [106, 'X-ELEM-CHAIR', 'Chair 1: the Name of its IfcBuildingElementProxyType'],
    [116, 'X-ELEM-CHAIR', 'Chair 2: the same type, the same layer'],
    [126, 'X-ELEM-DESK', 'Desk A: no type, its ObjectType'],
    [136, 'X-ELEM-PLANTER', 'no type and no ObjectType: its Name'],
    [146, 'X-ELEM-SHELF_A_B_60_40_OAK', 'a Name with < / > : * and quotes'],
    [156, 'X-ELEM-LAMP', 'a type that has no Name: the element\'s ObjectType'],
    [166, GENERIC_LAYER, 'no type, no ObjectType, no Name: the plain generic layer'],
    [176, 'A-FURN', 'an IfcFurniture with an ObjectType: its class says what it is'],
  ] as const)('#%i is on %s (%s)', (id, layer) => {
    expect(layerOf(store, id)).toBe(layer);
    expect(layerOf(store, id, 'SEEN')).toBe(layer);
    expect(layer).not.toMatch(FORBIDDEN);
  });

  it('its hidden lines are on that sublayer\'s -HIDD twin', () => {
    expect(layerOf(store, 106, 'HIDDEN')).toBe('X-ELEM-CHAIR-HIDD');
    expect(layerOf(store, 166, 'HIDDEN')).toBe('X-ELEM-HIDD');
  });

  it('a viewport\'s pens keep two kinds of proxy apart and two of one kind together', () => {
    const { split } = elementPens(dxfSheetOptionsOf({ layers: 'element', units: 'paper' }, store), undefined);
    const key = (id: number) => split?.({ ifcType: 'IfcBuildingElementProxy', entityId: id });
    expect(key(106)).toBeDefined();
    expect(key(106)).toBe(key(116));
    expect(key(106)).not.toBe(key(126));
    expect(key(126)).not.toBe(key(166));
  });

  it('the project\'s own CAD layer rules still win, and by pen nothing is split', () => {
    const own: CadLayerRule[] = [{ id: 'p', ifcClasses: ['IfcBuildingElementProxy'], layer: 'Z-PROXY' }];
    expect(layerOf(store, 106, 'CUT', own)).toBe('Z-PROXY');
    expect(layerOf(store, 106, 'CUT', [])).toBe('CUT');
    expect(dxfSheetOptionsOf({ layers: 'pen', units: 'paper' }, store).sublayerOf).toBeUndefined();
  });

  it('reads a model\'s names once: the same map for every sheet', () => {
    expect(elementSublayersOf(store)).toBe(elementSublayersOf(store));
    expect([...elementSublayersOf(store)].sort((a, b) => a[0] - b[0])).toEqual([[106, 'CHAIR'], [116, 'CHAIR'], [126, 'DESK'], [136, 'PLANTER'], [146, 'SHELF_A_B_60_40_OAK'], [156, 'LAMP']]);
  });
});

describe('a name as one field of a layer name', () => {
  it('holds none of the characters a layer name may not, nor the hyphen between fields', () => {
    const name = sublayerName('a<b>c/d\\e"f:g;h?i*j|k=l`m-n');
    expect(name).toBe('A_B_C_D_E_F_G_H_I_J_K_L_M_N');
    expect(name).not.toMatch(FORBIDDEN);
  });

  it('is the same for names that differ in case, in diacritics or in spaces only, as CAD reads layer names', () => {
    expect(sublayerName('Scaun înalt')).toBe('SCAUN_INALT');
    expect(sublayerName('  scaun   inalt ')).toBe('SCAUN_INALT');
    expect(sublayerName('SCAUN ÎNALT')).toBe('SCAUN_INALT');
  });

  it('is cut to its longest length, with no separator left at its end', () => {
    const long = sublayerName(`${'x'.repeat(SUBLAYER_NAME_MAX - 1)} and more`);
    expect(long).toBe('X'.repeat(SUBLAYER_NAME_MAX - 1));
    expect(sublayerName('y'.repeat(300))).toHaveLength(SUBLAYER_NAME_MAX);
  });

  it('never spells a field the generic layer\'s own rules use: a kind named "Hidd" is not on the hidden-line layer', async () => {
    expect(RESERVED_SUBLAYERS).toContain('HIDD');
    for (const raw of ['Hidd', 'HIDD', ' hidd ', 'hidd_', '-Hidd-']) expect(sublayerName(raw), raw).toBe('HIDD_');
    // Only the whole field is reserved.
    expect(sublayerName('Hidden')).toBe('HIDDEN');
    expect(sublayerName('Hidd 2')).toBe('HIDD_2');
    // Every suffix the standard's rules put after the generic layer's name is reserved.
    const suffixes = elementLayerRules().filter((r) => r.sublayerBase && r.layer !== r.sublayerBase).map((r) => r.layer.slice((r.sublayerBase as string).length + 1));
    expect(suffixes.length).toBeGreaterThan(0);
    for (const suffix of suffixes) expect(RESERVED_SUBLAYERS, suffix).toContain(suffix);

    // On a model: two proxies named Hidd and one that says nothing. Their seen and hidden lines are on four layers, none shared.
    const store = (await openModel(proxyModel(['Hidd', 'Hidd', '']), { geometry: false })).dataStore;
    expect(layerOf(store, 100)).toBe('X-ELEM-HIDD_');
    expect(layerOf(store, 100, 'HIDDEN')).toBe('X-ELEM-HIDD_-HIDD');
    expect(layerOf(store, 102)).toBe(GENERIC_LAYER);
    expect(layerOf(store, 102, 'HIDDEN')).toBe('X-ELEM-HIDD');
    expect(layerOf(store, 100)).not.toMatch(FORBIDDEN);
  });

  it('is empty when nothing of the name can be written', () => {
    for (const raw of ['', '   ', '---', '<>', '椅子']) expect(sublayerName(raw), raw).toBe('');
  });
});

const HEAD = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('proxies'),'2;1');\nFILE_NAME('p.ifc','2026-12-21T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n`;
/** A model of proxies named `names` ('' for one with no Name), in that order, from express id 100 on; no geometry. */
function proxyModel(names: readonly string[]): Uint8Array {
  const gid = (n: number) => `0${String(n).padStart(21, '0')}`;
  const ids = names.map((_, i) => 100 + i);
  return new TextEncoder().encode(`${HEAD}#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('${gid(1)}',$,'P',$,$,$,$,$,#2);
#6=IFCBUILDINGSTOREY('${gid(2)}',$,'Ground',$,$,$,$,$,.ELEMENT.,0.);
${names.map((name, i) => `#${ids[i]}=IFCBUILDINGELEMENTPROXY('${gid(ids[i])}',$,${name ? `'${name}'` : '$'},$,$,$,$,$,.NOTDEFINED.);`).join('\n')}
#50=IFCRELCONTAINEDINSPATIALSTRUCTURE('${gid(3)}',$,$,$,(${ids.map((id) => `#${id}`).join(',')}),#6);
ENDSEC;\nEND-ISO-10303-21;\n`);
}
const sublayersOf = async (names: readonly string[]) => elementSublayersOf((await openModel(proxyModel(names), { geometry: false })).dataStore);

describe(`at most ${SUBLAYER_CAP} sublayers a model`, () => {
  it('a model with as many kinds as the cap has a layer for each', async () => {
    const names = Array.from({ length: SUBLAYER_CAP }, (_, i) => `Kind ${i}`);
    const found = await sublayersOf(names);
    expect(new Set(found.values()).size).toBe(SUBLAYER_CAP);
    expect(found.size).toBe(SUBLAYER_CAP);
  });

  it('a model of thousands of proxies, each with a name of its own, has the cap\'s layers and no more, the names elements share first', async () => {
    // 3000 numbered proxies, and among them three chairs and two desks.
    const names = Array.from({ length: 3000 }, (_, i) => `Proxy ${i}`);
    names.splice(10, 0, 'Chair');
    names.splice(500, 0, 'Desk', 'Chair');
    names.push('Chair', 'Desk');
    const store = (await openModel(proxyModel(names), { geometry: false })).dataStore;
    const found = elementSublayersOf(store);
    const kinds = new Set(found.values());
    expect(kinds.size).toBe(SUBLAYER_CAP);
    expect(kinds.has('CHAIR') && kinds.has('DESK')).toBe(true);
    // The five chairs and desks, and one numbered proxy for each place left under the cap, the first by name.
    expect(found.size).toBe(5 + SUBLAYER_CAP - 2);
    expect(kinds.has('PROXY_0')).toBe(true);
    // Any other numbered proxy stays on the plain generic layer: the layer table holds the cap's layers and X-ELEM, not 3002.
    const numbered = 100 + names.indexOf('Proxy 2999');
    expect(found.has(numbered)).toBe(false);
    expect(layerOf(store, numbered)).toBe(GENERIC_LAYER);
    expect(layerOf(store, 100 + names.indexOf('Chair'))).toBe('X-ELEM-CHAIR');
    expect(new Set(names.map((_, i) => layerOf(store, 100 + i))).size).toBe(SUBLAYER_CAP + 1);
  });

  it('one name more than the cap costs one layer, not every name a single element has', () => {
    // Three names elements share and 45 a single element has: 48, the cap. One more single name was a drop to three layers.
    const shared: [string, number][] = [['CHAIR', 9], ['DESK', 4], ['LAMP', 2]];
    const single = (n: number) => Array.from({ length: n }, (_, i): [string, number] => [`S${String(i).padStart(2, '0')}`, 1]);
    expect(keptSublayers(new Map([...shared, ...single(45)])).size).toBe(SUBLAYER_CAP);
    const kept = keptSublayers(new Map([...single(46), ...shared]));
    expect(kept.size).toBe(SUBLAYER_CAP);
    for (const [name] of shared) expect(kept.has(name), name).toBe(true);
    // The single names fill the 45 places left, by name: only the last is left on the plain layer.
    expect(single(46).map(([name]) => name).filter((name) => !kept.has(name))).toEqual(['S45']);
    // And so on: each further name leaves one more out, and the shared ones stay however many single ones there are.
    for (const n of [47, 60, 500]) {
      const more = keptSublayers(new Map([...shared, ...single(n)]));
      expect(more.size, String(n)).toBe(SUBLAYER_CAP);
      expect(shared.every(([name]) => more.has(name)), String(n)).toBe(true);
    }
  });

  it('the same on a model: 3 kinds of several proxies and 46 of one each give 48 sublayers', async () => {
    const names = [...Array.from({ length: 46 }, (_, i) => `Single ${String(i).padStart(2, '0')}`), 'Chair', 'Chair', 'Desk', 'Desk', 'Lamp', 'Lamp'];
    const found = await sublayersOf(names);
    const kinds = new Set(found.values());
    expect(kinds.size).toBe(SUBLAYER_CAP);
    expect(['CHAIR', 'DESK', 'LAMP'].every((k) => kinds.has(k))).toBe(true);
    expect(found.size).toBe(6 + 45);
    expect(kinds.has('SINGLE_45')).toBe(false);
  });

  it('over the cap the names the most elements share are kept, by name where equal, whatever the order they are met in', () => {
    // 60 names: K00 on 61 elements, each next on two fewer down to K29 on 3, K30 to K59 on 2 each, and one more on a single element.
    const counts: [string, number][] = [...Array.from({ length: 60 }, (_, i): [string, number] => [`K${String(i).padStart(2, '0')}`, Math.max(2, 61 - i * 2)]), ['ONLY_ONE', 1]];
    const kept = keptSublayers(new Map(counts));
    expect(kept.size).toBe(SUBLAYER_CAP);
    expect([...kept].sort()).toEqual(counts.slice(0, SUBLAYER_CAP).map(([name]) => name));
    expect(kept.has('ONLY_ONE')).toBe(false);
    expect([...keptSublayers(new Map([...counts].reverse()))].sort()).toEqual([...kept].sort());
  });

  it('within the cap every name is kept, one element or many', () => {
    expect([...keptSublayers(new Map([['A', 1], ['B', 7]]))].sort()).toEqual(['A', 'B']);
  });
});

// That a line or a cut face with no element keeps its pen layer (CUT, SEEN, HIDDEN, FILL, SHEET) is held by `dxf-unowned-layers.test.ts`.
describe('by element, what is drafted with no layer of its own is with the drafted marks', () => {
  it('a line drafted on the app\'s layer "0", or on a layer that is gone, is with the drafted marks, not on layer 0', () => {
    expect(layerOfTags(lineTags(DEFAULT_DRAFT_LAYER, {}))).toBe('A-ANNO-SYMB');
    expect(layerOfTags(layerTags(undefined))).toBe('A-ANNO-SYMB');
    // What says its kind keeps the kind's layer, and a layer of the person's own keeps its name.
    expect(layerOfTags(layerTags(DEFAULT_DRAFT_LAYER, 'dimension'))).toBe('A-ANNO-DIMS');
    expect(layerOfTags(lineTags({ ...DEFAULT_DRAFT_LAYER, id: 'd', name: 'Demolition' }, {}))).toBe('Demolition');
  });

  it('a sheet written by element has no entity on layer 0 and none of an element\'s layers for a line with no element', () => {
    const run = (y: number) => [{ x: 10, y }, { x: 60, y }];
    const sheet: SheetGraphic = {
      sheetId: 's', number: 'A-101', name: 'Plan', paper: { w: 420, h: 297 },
      frame: [[{ x: 5, y: 5 }, { x: 415, y: 5 }, { x: 415, y: 292 }, { x: 5, y: 292 }, { x: 5, y: 5 }], run(20)],
      fills: [], cut: [], lines: [],
      pens: [
        // No element: a line the cut names no element for, a hatch, a membrane, a symbol of no class.
        { layer: 'CUT', stroke: '#000000', width: 0.5, fill: null, runs: [run(100)], regions: [] },
        { layer: 'SEEN', stroke: '#000000', width: 0.25, fill: null, runs: [run(110)], regions: [] },
        { layer: 'HIDDEN', stroke: '#000000', width: 0.18, fill: null, dash: [2, 1], runs: [run(120)], regions: [] },
        { layer: 'SYMBOLS', stroke: '#000000', width: 0.25, fill: null, runs: [run(130)], regions: [] },
        { layer: 'HATCH', stroke: '#000000', width: 0.13, fill: null, runs: [run(135)], regions: [] },
        { layer: 'MEMBRANE', stroke: '#000000', width: 0.7, fill: null, dash: [2, 1], runs: [run(137)], regions: [] },
        // An element: a wall, a proxy that is a chair and one that says nothing, a door's symbol.
        { layer: 'CUT', stroke: '#000000', width: 0.5, fill: null, runs: [run(140)], regions: [], ifcType: 'IfcWall', external: true },
        { layer: 'SEEN', stroke: '#000000', width: 0.25, fill: null, runs: [run(150)], regions: [], ifcType: 'IfcBuildingElementProxy', sublayer: 'CHAIR' },
        { layer: 'HIDDEN', stroke: '#000000', width: 0.18, fill: null, dash: [2, 1], runs: [run(160)], regions: [], ifcType: 'IfcBuildingElementProxy', sublayer: 'CHAIR' },
        { layer: 'SEEN', stroke: '#000000', width: 0.25, fill: null, runs: [run(170)], regions: [], ifcType: 'IfcBuildingElementProxy' },
        { layer: 'SYMBOLS', stroke: '#000000', width: 0.25, fill: null, runs: [run(180)], regions: [], ifcType: 'IfcDoor' },
      ],
      strokes: [{ colour: '#000000', width: 0.25, runs: [run(190)], dxf: lineTags(DEFAULT_DRAFT_LAYER, {}) }],
      symbols: { strokes: [run(200)], solids: [] }, marks: [], texts: [
        { at: { x: 20, y: 30 }, text: 'Plan 1:100', size: 3.5, layer: 'VIEWPORT-LABELS' },
        { at: { x: 30, y: 280 }, text: 'A-101', size: 5, layer: 'TITLEBLOCK' },
      ],
      images: [], underlays: [], viewports: [],
    };
    const layers = dxfLayers(dxfText(sheet, { layers: 'element' }));
    expect(layers).toEqual([
      'A-ANNO-NRTH', 'A-ANNO-PATT', 'A-ANNO-SYMB', 'A-ANNO-SYMB-OPNG', 'A-ANNO-TITL', 'A-ANNO-TTLB', 'A-ANNO-TTLB-BORD', 'A-DETL-MEMB', 'A-DOOR-SYMB', 'A-WALL-EXTR', 'CUT', 'HIDDEN', 'SEEN',
      'X-ELEM', 'X-ELEM-CHAIR', 'X-ELEM-CHAIR-HIDD',
    ].sort());
    expect(layers).not.toContain('0');
    // By pen the same sheet names no element and no proxy: the print file is as it was.
    expect(dxfLayers(dxfText(sheet)).filter((l) => /^(A|X)-/.test(l))).toEqual([]);
  });
});
