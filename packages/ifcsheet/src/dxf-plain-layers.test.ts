/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * By element, a line that is no element stayed on its pen layer: a file had A-WALL-EXTR beside FRAME, TITLEBLOCK, VIEWPORT-LABELS and,
 * for an element of a class the table did not name, CUT and SEEN. Now every tag the app's sheet and the engine's put on a thing
 * resolves to a named layer (`PLAIN_LAYERS`, `NO_ELEMENT_LAYER`, the generic layer), through the one step both writers take
 * (`penTags` or `layerTags`, then `layerAndPens`). By pen the same tags give the layers they always gave.
 */

import { describe, expect, it } from 'vitest';
import { REFERENCE_LAYER } from './cross-ref/reference-layer.js';
import { layerAndPens } from './dxf-cad-layers.js';
import { dxfCadRules, GENERIC_LAYER, NO_ELEMENT_LAYER, PLAIN_LAYERS, SCHEME_LAYER, UNNAMED_SHEET_LAYER } from './dxf-export-options.js';
import { layerTags, lineTags, penTags, type DxfSubject, type DxfTags } from './dxf-pen-tags.js';
import type { DraftLayer } from './draft-types.js';

const resolve = (tags: DxfTags, scheme: 'pen' | 'element') => layerAndPens(dxfCadRules(undefined, scheme), (name) => (tags as Record<string, string | undefined>)[`data-dxf-${name}`], tags['data-dxf-layer'] ?? 'SHEET', '#000000').name;
const pen = (source: string, subject: DxfSubject = {}, scheme: 'pen' | 'element' = 'element') => resolve(penTags(source, 0.25, false, '#000000', subject), scheme);

/** Every layer a drawing's pen or a sheet's part is tagged with, in the app and the engine. */
const PEN_SOURCES = ['CUT', 'SEEN', 'HIDDEN', 'FILL', 'COLOUR', 'HATCH', 'MEMBRANE', 'SYMBOLS'];
const SOURCES = [...PEN_SOURCES, ...PLAIN_LAYERS.map(([source]) => source)];

describe('by element, what is no element has a named layer of its own', () => {
  it.each(PLAIN_LAYERS.map(([source, layer]) => [source, layer]))('%s goes on %s', (source, layer) => {
    expect(pen(source)).toBe(layer);
  });

  it('the kinds a sheet always has are each on their own layer', () => {
    const named = new Map(PLAIN_LAYERS);
    expect(named.get('FRAME')).toBe('A-ANNO-TTLB-BRDR');
    expect(named.get('TITLEBLOCK')).toBe('A-ANNO-TTLB');
    expect(named.get('VIEWPORT-LABELS')).toBe('A-ANNO-TITL');
    expect(named.get('SITE-SYMBOLS')).toBe('A-ANNO-NRTH');
    expect(named.get('LEGEND')).toBe('A-ANNO-LEGN');
    expect(named.get('GRID')).toBe('A-GRID');
    expect(named.get('SHEET')).toBe(UNNAMED_SHEET_LAYER);
  });

  it('no tag resolves to a pen layer, with a class the table names, one it does not, or none', () => {
    const plain = new Set(SOURCES);
    for (const source of SOURCES) {
      for (const subject of [{}, { ifcType: 'IfcWall' }, { ifcType: 'IfcRamp' }, { ifcType: 'IfcBuildingElementProxy', nameKey: 'BOLLARD' }]) {
        const layer = pen(source, subject);
        expect(plain.has(layer), `${source} ${subject.ifcType ?? ''} -> ${layer}`).toBe(false);
        expect(layer).toMatch(/^[ACSX]-[A-Z0-9]+(-[A-Z0-9]+)*$/);
      }
    }
  });

  it('drawing linework that names no element is on X-LINE, its hidden lines on X-LINE-HIDD', () => {
    expect(pen('CUT')).toBe(NO_ELEMENT_LAYER);
    expect(pen('SEEN')).toBe(NO_ELEMENT_LAYER);
    expect(pen('FILL')).toBe(NO_ELEMENT_LAYER);
    expect(pen('HIDDEN')).toBe(`${NO_ELEMENT_LAYER}-HIDD`);
  });

  it('an element of a class the table does not name is on the generic layer, not on a pen layer and not with the lines of no element', () => {
    for (const source of ['CUT', 'SEEN', 'FILL', 'HATCH']) expect(pen(source, { ifcType: 'IfcRamp' }), source).toBe(GENERIC_LAYER);
    expect(pen('HIDDEN', { ifcType: 'IfcRamp' })).toBe(`${GENERIC_LAYER}-HIDD`);
  });

  it('an element\'s line, fill and hatch stay on its class\'s layer', () => {
    for (const source of ['CUT', 'SEEN', 'FILL', 'HATCH']) expect(pen(source, { ifcType: 'IfcWall', external: true }), source).toBe('A-WALL-EXTR');
    expect(pen('HIDDEN', { ifcType: 'IfcSlab' })).toBe('A-FLOR-HIDD');
    expect(pen('SYMBOLS', { ifcType: 'IfcWindow' })).toBe('A-GLAZ-SYMB');
  });

  it('a colour scheme\'s fill is on one layer whether or not its sheet knows the class of what it colours', () => {
    expect(pen('COLOUR')).toBe(SCHEME_LAYER);
    expect(pen('COLOUR', { ifcType: 'IfcSpace' })).toBe(SCHEME_LAYER);
    expect(pen('COLOUR', { ifcType: 'IfcWall', external: true })).toBe(SCHEME_LAYER);
  });

  it('a drafted line keeps its drafting layer; a dimension, a text, a hatch and the reference marks go on the annotation layers, as before', () => {
    const mine: DraftLayer = { id: 'l', name: 'Survey lines', color: '#ff0000', visible: true, locked: false };
    expect(resolve(lineTags(mine, {}), 'element')).toBe('Survey lines');
    expect(resolve(layerTags(mine, 'dimension'), 'element')).toBe('A-ANNO-DIMS');
    expect(resolve(layerTags(mine, 'text'), 'element')).toBe('A-ANNO-TEXT');
    expect(resolve(layerTags(mine, 'hatch'), 'element')).toBe('A-ANNO-PATT');
    expect(resolve(layerTags(REFERENCE_LAYER), 'element')).toBe('A-ANNO-SYMB');
    expect(resolve(layerTags(REFERENCE_LAYER, 'text'), 'element')).toBe('A-ANNO-SYMB');
  });
});

describe('by pen, nothing changes: every tag gives the layer it names', () => {
  it.each(SOURCES)('%s stays %s', (source) => {
    for (const subject of [{}, { ifcType: 'IfcWall', external: true }, { ifcType: 'IfcRamp' }, { ifcType: 'IfcBuildingElementProxy', nameKey: 'BOLLARD' }]) expect(pen(source, subject, 'pen')).toBe(source);
  });

  it('and a project\'s own rules still stand in place of the element names', () => {
    const own = [{ id: 'w', ifcClasses: ['IfcWall'], layer: 'WALLS' }];
    const tags = penTags('FRAME', 0.5);
    expect(layerAndPens(dxfCadRules(own, 'element'), (name) => (tags as Record<string, string | undefined>)[`data-dxf-${name}`], 'FRAME', '#000000').name).toBe('FRAME');
  });
});
