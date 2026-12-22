/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The last item of CAD-ready DXF (ROADMAP, milestone 2): by element, what carries no element was on the layer of the pen that draws it
 * (FRAME, TITLEBLOCK, VIEWPORT-LABELS, HATCH, GRID, ...). Each is now on a layer named for what it is (`dxf-unowned-layers.ts`). What
 * keeps its pen layer: a line or a cut face with no element, and an element whose class has no row. What keeps its own name: a drafting
 * layer or an underlay layer named like a pen. By pen nothing changes. The files `ifcsheet build --dxf` writes from AC20-FZK-Haus are
 * in `dxf-unowned-layers.fzk.test.ts`; the app's own tags in `apps/viewer/src/components/viewer/sheets/unowned-layers.app.test.tsx`.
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

  // Review of 2026-12-22 (B1): the rows matched by the tag's text alone, case ignored, so a person's layer "Grid" went to A-GRID and
  // a structural "frame" to the sheet's border. A row is for a pen of the drawing itself only.
  describe('a layer a person or another file named with a pen\'s word keeps its name', () => {
    const drafted = (name: string) => ({ ...DEFAULT_DRAFT_LAYER, id: `layer-${name}`, name });
    /** What a DXF underlay's line carries in the app's sheet: its file's layer name and colour, nothing else. */
    const underlay = (layer: string): DxfTags => ({ 'data-dxf-layer': layer, 'data-dxf-color': '#ff0000', 'data-dxf-lw': undefined, 'data-dxf-ltype': undefined });

    it('drafting layers "Grid" and "frame", and an underlay\'s layer HATCH, where the pens GRID, FRAME and HATCH are on the standard\'s', () => {
      expect(layerOf(lineTags(drafted('Grid'), {}))).toBe('Grid');
      expect(layerOf(lineTags(drafted('frame'), {}))).toBe('frame');
      expect(layerOf(underlay('HATCH'))).toBe('HATCH');
      // The pens of the same words, beside them.
      expect(layerOf(penTags('GRID', 0.18))).toBe('A-GRID');
      expect(layerOf(penTags('FRAME', 0.5))).toBe('A-ANNO-TTLB-BORD');
      expect(layerOf(penTags('HATCH', 0.13))).toBe('A-ANNO-PATT');
    });

    it.each(SOURCES.map((s) => [s]))('%s: as a drafting layer in any case, with or without a kind, and as an underlay layer', (source) => {
      const title = source[0] + source.slice(1).toLowerCase();
      for (const name of [source, source.toLowerCase(), title]) {
        expect(layerOf(lineTags(drafted(name), {})), name).toBe(name);
        expect(layerOf(underlay(name)), `underlay ${name}`).toBe(name);
      }
      // A drafted text, dimension or hatch on such a layer is still an annotation of its kind, as on any other layer.
      expect(layerOf(layerTags(drafted(title), 'text'))).toBe('A-ANNO-TEXT');
    });
  });

  // Review of 2026-12-22 (S1): IfcRamp has no row, and its hatch went to A-ANNO-PATT, the layer of "a hatch no element owns".
  it('an element whose class has no row keeps its pens: its hatch, symbol and colour are not on the layers of what has no element', () => {
    const ramp = { ifcType: 'IfcRamp' };
    expect(layerOf(penTags('CUT', 0.5, false, '#000000', ramp))).toBe('CUT');
    expect(layerOf(penTags('HATCH', 0.13, false, '#000000', ramp))).toBe('HATCH');
    expect(layerOf(penTags('COLOUR', 0, false, '#ff0000', ramp))).toBe('COLOUR');
    expect(layerOf(penTags('SYMBOLS', 0.25, false, '#000000', ramp))).toBe('SYMBOLS');
    // With no element at all the same pens are on the rows' layers.
    expect(layerOf(penTags('HATCH', 0.13))).toBe('A-ANNO-PATT');
    expect(layerOf(penTags('COLOUR', 0, false, '#ff0000'))).toBe('A-AREA-PATT');
    expect(layerOf(penTags('SYMBOLS', 0.25))).toBe('A-ANNO-SYMB-OPNG');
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

  it('a ramp, whose class has no row, is whole on its pens\' layers, and a line drafted on a layer named "Grid" or "frame" is on that layer', () => {
    const named = (name: string) => lineTags({ ...DEFAULT_DRAFT_LAYER, id: name, name }, {});
    const ramp: SheetGraphic = {
      ...sheet,
      fills: [{ loops: [ring(100, 100, 140, 130)], colour: '#ffcc00', ifcType: 'IfcRamp' }],
      pens: [
        { layer: 'CUT', stroke: '#000000', width: 0.5, fill: null, runs: [run(100)], regions: [], ifcType: 'IfcRamp' },
        { layer: 'HATCH', stroke: '#000000', width: 0.13, fill: null, runs: [run(105)], regions: [], ifcType: 'IfcRamp' },
      ],
      strokes: [
        { colour: '#000000', width: 0.25, runs: [run(150)], dxf: named('Grid') },
        { colour: '#000000', width: 0.25, runs: [run(160)], dxf: named('frame') },
      ],
      symbols: { strokes: [], solids: [] }, marks: [], texts: [],
    };
    const text = dxfText(ramp, { layers: 'element' });
    const count = (layer: string) => dxfEntities(text).filter((e) => e.layer === layer).length;
    expect(dxfLayers(text)).toEqual(['A-ANNO-TTLB', 'A-ANNO-TTLB-BORD', 'COLOUR', 'CUT', 'Grid', 'HATCH', 'frame']);
    expect([count('CUT'), count('HATCH'), count('COLOUR'), count('Grid'), count('frame')]).toEqual([1, 1, 1, 1, 1]);
    // The sheet's own frame is still on the border's layer, one outline: the drafted "frame" did not join it.
    expect(count('A-ANNO-TTLB-BORD')).toBe(1);
  });

  it('by pen the same sheet is on the pens\' layers, as before', () => {
    const layers = dxfLayers(dxfText(sheet));
    for (const name of ['COLOUR', 'CUT', 'FRAME', 'HATCH', 'LEGEND', 'MEMBRANE', 'REFERENCES', 'SITE-SYMBOLS', 'SYMBOLS', 'TITLEBLOCK', 'VIEWPORT-LABELS']) expect(layers, name).toContain(name);
    expect(layers.filter((l) => /^[AC]-/.test(l))).toEqual([]);
  });
});
