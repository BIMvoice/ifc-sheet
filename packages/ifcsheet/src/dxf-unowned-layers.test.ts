/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The last item of CAD-ready DXF (ROADMAP, milestone 2): by element, what carries no element was on the layer of the pen that draws it
 * (FRAME, TITLEBLOCK, VIEWPORT-LABELS, HATCH, GRID, ...). Each is now on a layer named for what it is (`dxf-unowned-layers.ts`), and only
 * a line or a cut face with no element keeps its pen layer. By pen nothing changes. The files `ifcsheet build --dxf` writes from
 * AC20-FZK-Haus are in `dxf-unowned-layers.fzk.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import type { CadLayerRule } from './cad-layers.js';
import { REFERENCE_LAYER } from './cross-ref/reference-layer.js';
import { DEFAULT_DRAFT_LAYER } from './default-draft-layer.js';
import { dxfEntities, dxfLayers, dxfText } from './__fixtures__/dxf-text.js';
import { layerAndPens } from './dxf-cad-layers.js';
import { dxfCadRules, elementLayerRules } from './dxf-export-options.js';
import { layerTags, lineTags, penTags, type DxfTags } from './dxf-pen-tags.js';
import { PEN_ONLY_LAYERS, UNOWNED_LAYERS } from './dxf-unowned-layers.js';
import type { SheetGraphic } from './sheet-graphic.js';

const layerOf = (tags: DxfTags, rules: readonly CadLayerRule[] = elementLayerRules()): string =>
  layerAndPens(rules, (n) => tags[`data-dxf-${n}` as keyof DxfTags], tags['data-dxf-layer'] ?? 'SHEET', '#000000').name;

const SOURCES = UNOWNED_LAYERS.map(([source]) => source);

describe('by element, what has no element is on a layer named for what it is', () => {
  it.each(UNOWNED_LAYERS.map(([source, layer]) => [source, layer]))('%s is on %s', (source, layer) => {
    expect(layerOf(penTags(source, 0.25))).toBe(layer);
    // By pen, and with no rules at all, it is where it was.
    expect(layerOf(penTags(source, 0.25), dxfCadRules(undefined, 'pen'))).toBe(source);
  });

  it('names the things an office asks for: the frame, the title block, a view title, a grid, a hatch with no owner', () => {
    const named = new Map(UNOWNED_LAYERS.map(([source, layer]) => [source, layer]));
    expect(named.get('FRAME')).toBe('A-ANNO-TTLB-BORD');
    expect(named.get('TITLEBLOCK')).toBe('A-ANNO-TTLB');
    expect(named.get('VIEWPORT-LABELS')).toBe('A-ANNO-TITL');
    expect(named.get('GRID')).toBe('A-GRID');
    expect(named.get('HATCH')).toBe('A-ANNO-PATT');
    expect(named.get('LEGEND')).toBe('A-ANNO-LEGN');
  });

  it('every name is a layer name of the standard: a discipline, then fields of capitals and digits, and no pen\'s name', () => {
    const layers = UNOWNED_LAYERS.map(([, layer]) => layer);
    for (const layer of layers) expect(layer).toMatch(/^[AC](-[A-Z0-9]{2,4})+$/);
    expect(layers.filter((l) => SOURCES.includes(l) || PEN_ONLY_LAYERS.includes(l))).toEqual([]);
    // One row a tag, and no hidden-line twin among them: `-HIDD` is an element's hidden lines.
    expect(new Set(SOURCES).size).toBe(SOURCES.length);
    expect(layers.filter((l) => l.endsWith('-HIDD'))).toEqual([]);
  });

  it('a section mark, a drafted line and a drafted annotation are on the annotation layers', () => {
    expect(layerOf(lineTags(REFERENCE_LAYER, {}))).toBe('A-ANNO-SYMB');
    expect(layerOf(layerTags(REFERENCE_LAYER, 'text'))).toBe('A-ANNO-SYMB');
    expect(layerOf(lineTags(DEFAULT_DRAFT_LAYER, {}))).toBe('A-ANNO-SYMB');
    expect(layerOf(layerTags(DEFAULT_DRAFT_LAYER, 'text'))).toBe('A-ANNO-TEXT');
    expect(layerOf(layerTags(DEFAULT_DRAFT_LAYER, 'dimension'))).toBe('A-ANNO-DIMS');
    expect(layerOf(layerTags(DEFAULT_DRAFT_LAYER, 'hatch'))).toBe('A-ANNO-PATT');
    // A layer a person named is theirs: it keeps its name.
    expect(layerOf(lineTags({ ...DEFAULT_DRAFT_LAYER, id: 'd', name: 'Demolition' }, {}))).toBe('Demolition');
  });

  it('an element still decides: its hatch, its symbol and its colour are on its own layer, not on the unowned one', () => {
    expect(layerOf(penTags('HATCH', 0.13, false, '#000000', { ifcType: 'IfcWall', external: true }))).toBe('A-WALL-EXTR');
    expect(layerOf(penTags('SYMBOLS', 0.25, false, '#000000', { ifcType: 'IfcDoor' }))).toBe('A-DOOR-SYMB');
    expect(layerOf(penTags('SYMBOLS', 0.25, false, '#000000', { ifcType: 'IfcWindow' }))).toBe('A-GLAZ-SYMB');
    expect(layerOf(penTags('COLOUR', 0, false, '#ff0000', { ifcType: 'IfcSpace' }))).toBe('A-AREA');
    expect(layerOf(penTags('HATCH', 0.13, false, '#000000', { ifcType: 'IfcBuildingElementProxy', sublayer: 'CHAIR' }))).toBe('X-ELEM-CHAIR');
  });

  it.each(PEN_ONLY_LAYERS.map((l) => [l]))('%s with no element keeps its name: nothing more is known about it', (source) => {
    expect(layerOf(penTags(source, 0.25, source === 'HIDDEN'))).toBe(source);
  });

  it('a project\'s own CAD layer rules still replace the element standard whole', () => {
    const own = dxfCadRules([{ id: 'own', source: 'CUT', ifcClasses: ['IfcWall'], layer: 'Z-WALL' }], 'element');
    expect(layerOf(penTags('FRAME', 0.5), own)).toBe('FRAME');
    expect(layerOf(penTags('TITLEBLOCK', 0.25), own)).toBe('TITLEBLOCK');
  });
});

describe('a sheet written by element', () => {
  const run = (y: number) => [{ x: 10, y }, { x: 60, y }];
  const ring = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }];
  const sheet: SheetGraphic = {
    sheetId: 's', number: 'A-101', name: 'Plan', paper: { w: 420, h: 297 },
    // The frame, then one rule of the title block.
    frame: [ring(5, 5, 415, 292), run(270)],
    fills: [{ loops: [ring(100, 100, 140, 130)], colour: '#ffcc00' }],
    cut: [], lines: [],
    pens: [
      { layer: 'CUT', stroke: '#000000', width: 0.5, fill: null, runs: [run(100)], regions: [], ifcType: 'IfcWall', external: true },
      { layer: 'HATCH', stroke: '#000000', width: 0.13, fill: null, runs: [run(105)], regions: [] },
      { layer: 'MEMBRANE', stroke: '#000000', width: 0.7, fill: null, runs: [run(110)], regions: [] },
      { layer: 'SYMBOLS', stroke: '#000000', width: 0.25, fill: null, runs: [run(115)], regions: [] },
    ],
    strokes: [
      // A section mark's line, a line a person drafted on the layer "0", and a view title's ring.
      { colour: '#000000', width: 0.35, runs: [run(150)], dxf: lineTags(REFERENCE_LAYER, {}) },
      { colour: '#000000', width: 0.25, runs: [run(160)], dxf: lineTags(DEFAULT_DRAFT_LAYER, {}) },
      { colour: '#000000', width: 0.25, runs: [ring(20, 200, 26, 206)], dxf: penTags('VIEWPORT-LABELS', 0.25) },
    ],
    symbols: { strokes: [run(220)], solids: [] }, marks: [run(230)],
    texts: [
      { at: { x: 30, y: 204 }, text: 'Ground floor 1:100', size: 3.5, layer: 'VIEWPORT-LABELS' },
      { at: { x: 300, y: 280 }, text: 'A-101', size: 5, layer: 'TITLEBLOCK', field: 'NUMBER' },
      { at: { x: 30, y: 222 }, text: 'N', size: 2.5, layer: 'SITE-SYMBOLS' },
    ],
    images: [], underlays: [], viewports: [],
  };
  const element = dxfText(sheet, { layers: 'element' });
  const on = (layer: string) => dxfEntities(element).filter((e) => e.layer === layer);

  it('draws the frame on A-ANNO-TTLB-BORD, whole, and the title block with its sheet number on A-ANNO-TTLB', () => {
    const frame = on('A-ANNO-TTLB-BORD');
    expect(frame.map((e) => [e.type, e.closed, e.points.length])).toEqual([['LWPOLYLINE', true, 4]]);
    const block = on('A-ANNO-TTLB');
    expect(block.some((e) => e.type === 'LWPOLYLINE' || e.type === 'LINE'), 'the title block\'s rule').toBe(true);
    expect(block.some((e) => e.type === 'TEXT'), 'the sheet number').toBe(true);
  });

  it('draws the view title and its ring on A-ANNO-TITL, the north arrow on A-ANNO-NRTH, the legend on A-ANNO-LEGN', () => {
    expect(on('A-ANNO-TITL').map((e) => e.type).sort()).toEqual(['LWPOLYLINE', 'TEXT']);
    expect(on('A-ANNO-NRTH').map((e) => e.type).sort()).toEqual(['LWPOLYLINE', 'TEXT']);
    expect(on('A-ANNO-LEGN').length).toBe(1);
  });

  it('draws the section mark and the drafted line on A-ANNO-SYMB, the ownerless hatch on A-ANNO-PATT, the scheme\'s fill on A-AREA-PATT', () => {
    expect(on('A-ANNO-SYMB').length).toBe(2);
    expect(on('A-ANNO-PATT').length).toBe(1);
    expect(on('A-AREA-PATT').map((e) => e.type)).toEqual(['HATCH']);
    expect(on('A-DETL-MEMB').length).toBe(1);
    expect(on('A-ANNO-SYMB-OPNG').length).toBe(1);
  });

  it('leaves no entity on a pen\'s layer, and none on layer 0', () => {
    const layers = dxfLayers(element);
    expect(layers.filter((l) => SOURCES.includes(l) || PEN_ONLY_LAYERS.includes(l) || l === '0' || l === REFERENCE_LAYER.name)).toEqual([]);
    expect(layers).toEqual([
      'A-ANNO-LEGN', 'A-ANNO-NRTH', 'A-ANNO-PATT', 'A-ANNO-SYMB', 'A-ANNO-SYMB-OPNG', 'A-ANNO-TITL', 'A-ANNO-TTLB', 'A-ANNO-TTLB-BORD', 'A-AREA-PATT', 'A-DETL-MEMB', 'A-WALL-EXTR',
    ]);
  });

  it('by pen the same sheet is on the pens\' layers, as before', () => {
    const layers = dxfLayers(dxfText(sheet));
    for (const name of ['COLOUR', 'CUT', 'FRAME', 'HATCH', 'LEGEND', 'MEMBRANE', 'REFERENCES', 'SITE-SYMBOLS', 'SYMBOLS', 'TITLEBLOCK', 'VIEWPORT-LABELS']) expect(layers, name).toContain(name);
    expect(layers.filter((l) => /^[AC]-/.test(l))).toEqual([]);
  });
});
