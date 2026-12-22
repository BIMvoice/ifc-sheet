/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * By element, a proxy goes on the layer of what it is called (`X-ELEM-<KEY>`, the engine's `dxf-element-name.ts`), and the app's sheet
 * and the engine's name it alike. One drawing goes through the app's pen builder (`viewportPens`), its tags (`penTags`) and the layer
 * step (`layerAndPens`), and through the engine's sheet (`sheetGraphic`) into its DXF; the layers of the proxies are compared.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { sheetGraphic, sheetGraphicToDxf } from '@bimvoice/ifcsheet/headless';
import { PEN_TABLE, type ProjectDocument, type ProjectSheet } from '@bimvoice/ifcsheet';
import { elementLayerKey, elementLayerRules } from '@bimvoice/ifcsheet/dxf';
import { layerAndPens } from './dxf-cad-layers.js';
import { penTags } from './dxf-tags.js';
import { viewportPens, type CadPenContext } from './viewport-pens.js';

/** What the model calls each element: two copies of one bollard type, a bench known by its ObjectType, a proxy nothing names, and a wall. */
const NAMES: Record<number, { typeName?: string; objectType?: string; name?: string }> = {
  1: { typeName: 'Bollard 120 / steel', name: 'Bollard:1' },
  2: { typeName: 'Bollard 120 / steel', name: 'Bollard:2' },
  3: { objectType: 'Park bench', name: 'Bench 3' },
  4: {},
  5: { typeName: 'Basic wall 240', name: 'Wall-1' },
};
const layerKeyOf = (id: number) => elementLayerKey(NAMES[id] ?? {});

const line = (entityId: number, ifcType: string, y: number) => ({ line: { start: { x: 0, y }, end: { x: 2, y } }, category: 'cut', visibility: 'visible', entityId, ifcType, modelIndex: 0, depth: 0 });
const drawing = {
  lines: [line(1, 'IfcBuildingElementProxy', 0), line(2, 'IfcBuildingElementProxy', 0.5), line(3, 'IfcBuildingElementProxy', 1), line(4, 'IfcBuildingElementProxy', 1.5), line(5, 'IfcWall', 3)],
  cutPolygons: [], bounds: { min: { x: -1, y: -1 }, max: { x: 3, y: 4 } }, config: { plane: { axis: 'y', position: 0, flipped: false } },
} as unknown as Drawing2D;

/** The layers the app's sheet puts the drawing's lines on, by element. */
function appLayers(cad: CadPenContext): string[] {
  const rules = elementLayerRules();
  const out = new Set<string>();
  for (const p of viewportPens(drawing, undefined, { scale: 1000, x: 1, y: 1 }, 'down', [], cad)) {
    if (!p.stroke) continue;
    const tags = penTags(p.layer, p.width, !!p.dash, p.stroke, p);
    out.add(layerAndPens(rules, (n) => tags[`data-dxf-${n}` as keyof typeof tags], p.layer, p.stroke).name);
  }
  return [...out].sort();
}

/** The layers of the engine's DXF of the same drawing on a sheet, by element. */
function engineLayers(keyOf?: (id: number) => string | undefined): string[] {
  const doc = { views: [{ id: 'v', kind: 'section', name: 'S', scale: 50 }], sheets: [], viewTemplates: [] } as unknown as ProjectDocument;
  const sheet = { id: 's', number: 'A-1', name: 'S', paper: 'A3', orientation: 'landscape', viewports: [{ viewId: 'v', x: 100, y: 100, scale: 50 }] } as unknown as ProjectSheet;
  const g = sheetGraphic(sheet, doc, new Map([['v', drawing]]), null, new Map(), undefined, undefined, PEN_TABLE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, { byElement: true, ...(keyOf ? { layerKeyOf: keyOf } : {}) });
  const lines = new TextDecoder('windows-1252').decode(sheetGraphicToDxf(g, { layers: 'element' })).split(/\r?\n/).map((l) => l.trim());
  const out = new Set<string>();
  const start = lines.findIndex((l, i) => l === 'ENTITIES' && lines[i - 1] === '2');
  for (let i = start + 1; i + 1 < lines.length && !(lines[i] === '0' && lines[i + 1] === 'ENDSEC'); i += 2) if (lines[i] === '8') out.add(lines[i + 1]);
  return [...out].sort();
}

const drawn = (layers: readonly string[]) => layers.filter((l) => /^(X-ELEM|A-WALL)/.test(l));

describe('by element, proxies split by what they are called: the app\'s sheet and the engine\'s agree', () => {
  const cad: CadPenContext = { materialOf: () => null, layerKeyOf };

  it('each proxy is on X-ELEM-<KEY>, the two bollards together, the unnamed one on X-ELEM, the wall on A-WALL whatever its type is called', () => {
    const app = drawn(appLayers(cad));
    assert.deepEqual(app, ['A-WALL', 'X-ELEM', 'X-ELEM-BOLLARD-120-STEEL', 'X-ELEM-PARK-BENCH']);
    assert.deepEqual(drawn(engineLayers(layerKeyOf)), app);
  });

  it('the app\'s pens are split by the name and carry it; the wall\'s pen carries none', () => {
    const pens = viewportPens(drawing, undefined, { scale: 1000, x: 1, y: 1 }, 'down', [], cad).filter((p) => p.stroke);
    assert.deepEqual(pens.map((p) => `${p.ifcType} ${p.nameKey ?? ''}`).sort(), ['IfcBuildingElementProxy ', 'IfcBuildingElementProxy BOLLARD-120-STEEL', 'IfcBuildingElementProxy PARK-BENCH', 'IfcWall ']);
  });

  it('with no names read, both leave every proxy on X-ELEM, as before', () => {
    const app = drawn(appLayers({ materialOf: () => null }));
    assert.deepEqual(app, ['A-WALL', 'X-ELEM']);
    assert.deepEqual(drawn(engineLayers()), app);
  });
});
