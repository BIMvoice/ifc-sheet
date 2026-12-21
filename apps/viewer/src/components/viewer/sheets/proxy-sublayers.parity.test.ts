/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rest of CAD-ready DXF (ROADMAP, milestone 2): by element, the app's sheet and `ifcsheet build --dxf` put each proxy on the same
 * sublayer of X-ELEM. The engine's fixture of proxies (`packages/ifcsheet/src/__fixtures__/proxy-layers.ifc`) is loaded as the app
 * holds a model; a line of each of its elements goes through the app's pens (`viewportPens` with the app's own `cadPenContext`), its
 * tags and the layer step, and the same lines through the engine's (`elementPens` with `dxfSheetOptionsOf`, what `build` draws a sheet
 * with). The naming rule itself is the engine's `dxf-element-sublayers.test.ts`.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { IfcParser, type IfcDataStore } from '@ifc-lite/parser';
import { dxfSheetOptionsOf, elementLayerRules, elementPens, layerAndPens, penTags } from '@bimvoice/ifcsheet/dxf';
import { cadPenContext } from '@/project/cad-layer-material';
import { useViewerStore } from '@/store';
import { viewportPens } from './viewport-pens';

const FIXTURE = fileURLToPath(new URL('../../../../../../packages/ifcsheet/src/__fixtures__/proxy-layers.ifc', import.meta.url));

/** The fixture's elements by express id: two chairs of one type, a desk by ObjectType, a planter and a shelf by Name, a lamp, a proxy that says nothing, a sofa that is an IfcFurniture. */
const ELEMENTS = [106, 116, 126, 136, 146, 156, 166, 176];

describe('by element, the app and the engine put a proxy on the same sublayer', () => {
  let store: IfcDataStore;
  let before0: ReturnType<typeof useViewerStore.getState>['models'];
  before(async () => {
    const bytes = readFileSync(FIXTURE);
    store = await new IfcParser().parseColumnar(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    before0 = useViewerStore.getState().models;
    useViewerStore.setState({ models: new Map([['m', { id: 'm', name: 'm', ifcDataStore: store, geometryResult: null, visible: true, idOffset: 0, maxExpressId: 1000 }]]) } as never);
  });
  after(() => useViewerStore.setState({ models: before0 }));

  const line = (entityId: number, y: number, category: 'cut' | 'projection' = 'cut') => ({
    line: { start: { x: 0, y }, end: { x: 1, y } }, category, visibility: 'visible', entityId, ifcType: store.entities.getTypeName(entityId), modelIndex: 0, depth: 0,
  });
  const layerOf = (source: string, width: number, dashed: boolean, stroke: string, subject: Parameters<typeof penTags>[4]) => {
    const tags = penTags(source, width, dashed, stroke, subject);
    return layerAndPens(elementLayerRules(), (n) => tags[`data-dxf-${n}` as keyof typeof tags], source, stroke);
  };

  it('each line is on the layer the engine names: X-ELEM-CHAIR, -DESK, -PLANTER, the shelf\'s, -LAMP, the plain X-ELEM, and A-FURN', () => {
    const lines = ELEMENTS.map((id, i) => line(id, i));
    const drawing = { lines, cutPolygons: [], bounds: null } as unknown as Drawing2D;

    // The app: the sheet's pens, split and tagged by its CAD pen context, each named as the DXF walker names its layer.
    const pens = viewportPens(drawing, undefined, { scale: 1000, x: 1, y: 1 }, 'down', [], cadPenContext(elementLayerRules())).filter((p) => p.stroke);
    const app = pens.map((p) => layerOf(p.layer, p.width, !!p.dash, p.stroke ?? '#000000', p).name).sort();

    // The engine: the viewport's element tags for the same lines, one pen per split.
    const element = elementPens(dxfSheetOptionsOf({ layers: 'element', units: 'paper' }, store), undefined);
    const groups = new Map(lines.map((l) => [element.split?.(l) ?? '', l]));
    const engine = [...groups.values()].map((l) => layerOf('CUT', 0.5, false, '#000000', element.tags(l)).name).sort();

    assert.deepEqual(app, engine);
    assert.deepEqual(engine, ['A-FURN', 'X-ELEM', 'X-ELEM-CHAIR', 'X-ELEM-DESK', 'X-ELEM-LAMP', 'X-ELEM-PLANTER', 'X-ELEM-SHELF_A_B_60_40_OAK']);
    assert.ok(!app.includes('0'), 'nothing on layer 0');
  });

  it('a line with no element keeps its pen layer beside them, in the app as in the engine', () => {
    const drawing = { lines: [line(106, 0), { ...line(106, 1), entityId: undefined, ifcType: undefined }], cutPolygons: [], bounds: null } as unknown as Drawing2D;
    const pens = viewportPens(drawing, undefined, { scale: 1000, x: 1, y: 1 }, 'down', [], cadPenContext(elementLayerRules())).filter((p) => p.stroke);
    const app = pens.map((p) => layerOf(p.layer, p.width, !!p.dash, p.stroke ?? '#000000', p).name).sort();
    const element = elementPens(dxfSheetOptionsOf({ layers: 'element', units: 'paper' }, store), undefined);
    const engine = [layerOf('CUT', 0.5, false, '#000000', element.tags({ ifcType: 'IfcBuildingElementProxy', entityId: 106 })).name, layerOf('CUT', 0.5, false, '#000000', element.tags({})).name].sort();
    assert.deepEqual(app, engine);
    assert.deepEqual(app, ['CUT', 'X-ELEM-CHAIR']);
  });
});
