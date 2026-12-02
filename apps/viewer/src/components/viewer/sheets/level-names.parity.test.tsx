/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #979: the storey name beside the figure of a level mark. The app's sheet prints the words the engine's layout (the PDF, SVG and DXF
 * of `ifcsheet build`) is written from: the name read from the storeys at the mark's height, only for a mark that asks for it or a view
 * that switches it on, and a renamed storey is renamed in both.
 */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { sheetFormat, type ProjectDocument } from '@bimvoice/ifcsheet';
import { sheetGraphic, sheetGraphicToDxf } from '@bimvoice/ifcsheet/headless';
import { cleanup, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { DraftEntity, DraftLayer } from '@/drafting/types';
import type { ProjectLevel, ProjectSheet, ProjectView, SheetViewport } from '@/project/types';
import { SheetPaper } from './SheetPaper';

const drawing = {
  bounds: { min: { x: 0, y: 0 }, max: { x: 30, y: 20 } },
  config: { plane: { axis: 'z', position: 0, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 1 },
  lines: [], cutPolygons: [], projectionPolygons: [],
  stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;
const elevation = (more: object = {}) => ({ id: 'v', kind: 'elevation', direction: 'south', name: 'South', createdAt: 0, scale: 100, ...more }) as unknown as ProjectView;
const vp: SheetViewport = { id: 'vp', viewId: 'v', x: 420, y: 297, scale: 100, width: 0, height: 0, center: null };
const sheet: ProjectSheet = { id: 's', number: 'A-201', name: 'Elevations', createdAt: 0, paper: 'A1', orientation: 'landscape', viewports: [vp] };
const layer: DraftLayer = { id: 'L', name: 'Marks', color: '#000000', visible: true, locked: false };
const ground: ProjectLevel = { name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['g0'] };
const roof: ProjectLevel = { name: 'Roof', elevation: 2.7, storeyGlobalIds: ['g1'] };

const mark = (id: string, value: number, more: object = {}): DraftEntity => ({ id, viewId: 'v', layerId: 'L', params: {}, shape: { type: 'level', p: { x: 31, y: value }, value, height: 0.25, ...more } } as DraftEntity);

/** The level texts the app's sheet shows and the engine's layout prints, for these drafts and this view. */
function bothSides(view: ProjectView, drafts: DraftEntity[], levels: ProjectLevel[]) {
  useProjectStore.setState({ draftLayers: [layer], levels });
  const ui = render(<SheetPaper sheet={sheet} projectName="Elevations" content={() => ({ view, drawing, drafts })} layers={[layer]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />);
  const locale = sheetFormat('en', useProjectStore.getState().unitsAndNumbers);
  const doc = { name: 'Elevations', models: [], views: [view], sheets: [sheet] } as unknown as ProjectDocument;
  const layout = sheetGraphic(sheet, doc, new Map([['v', drawing]]), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, { north: null, locale },
    { annotations: { drafts, layers: [layer], groups: [], book: { textStyles: [], dimStyles: [] }, levels, locale } });
  const level = /^[±+−-]\d/;
  return {
    screen: [...ui.querySelectorAll('text')].map((t) => (t.textContent ?? '').trim()).filter((t) => level.test(t)).sort(),
    engine: layout.texts.map((t) => t.text).filter((t) => level.test(t)).sort(),
    dxf: new TextDecoder('windows-1252').decode(sheetGraphicToDxf(layout)),
  };
}

afterEach(() => { cleanup(); resetProject(); });

describe('the storey name of a level mark, on the screen and in the engine (#979)', () => {
  it('a mark that asks for its name prints it after the figure on both, and in the DXF', () => {
    const { screen, engine, dxf } = bothSides(elevation(), [mark('a', 0, { showName: true }), mark('b', 2.7, { showName: true }), mark('c', 6.32, { showName: true })], [ground, roof]);
    assert.deepEqual(engine, ['+2.70 Roof', '+6.32', '±0.00 Ground Floor']);
    assert.deepEqual(screen, engine);
    assert.ok(dxf.includes('+2.70 Roof') && dxf.includes('±0.00 Ground Floor'), 'the DXF holds the names');
  });

  it('a mark saved without a name prints the figure alone on both, until the view switches names on', () => {
    const drafts = [mark('a', 2.7)];
    const plain = bothSides(elevation(), drafts, [ground, roof]);
    assert.deepEqual(plain.engine, ['+2.70']);
    assert.deepEqual(plain.screen, plain.engine);
    cleanup();
    const named = bothSides(elevation({ levelNames: true }), drafts, [ground, roof]);
    assert.deepEqual(named.engine, ['+2.70 Roof']);
    assert.deepEqual(named.screen, named.engine);
  });

  it('a project saved before names existed gives the same DXF whatever storeys the sheet knows: issued drawings do not change silently', () => {
    const view = elevation();
    const drafts = [mark('a', 0), mark('b', 2.7), mark('c', 6.32)];
    const doc = { name: 'Elevations', models: [], views: [view], sheets: [sheet] } as unknown as ProjectDocument;
    const locale = sheetFormat('en', useProjectStore.getState().unitsAndNumbers);
    const dxf = (levels?: ProjectLevel[]) => new TextDecoder('windows-1252').decode(sheetGraphicToDxf(sheetGraphic(sheet, doc, new Map([['v', drawing]]), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, { north: null, locale },
      { annotations: { drafts, layers: [layer], groups: [], book: { textStyles: [], dimStyles: [] }, ...(levels ? { levels } : {}), locale } })));
    const before = dxf();
    assert.ok(before.includes('+2.70') && !before.includes('Roof'));
    assert.equal(dxf([ground, roof]), before);
  });

  it('a storey renamed in the model is renamed on both, with nothing in the drafts changed', () => {
    const drafts = [mark('a', 2.7, { showName: true })];
    const before = bothSides(elevation(), drafts, [ground, roof]);
    cleanup();
    const after = bothSides(elevation(), drafts, [ground, { ...roof, name: 'Wall plate' }]);
    assert.deepEqual(before.screen, ['+2.70 Roof']);
    assert.deepEqual(after.engine, ['+2.70 Wall plate']);
    assert.deepEqual(after.screen, after.engine);
    assert.equal('storeyName' in drafts[0].shape, false);
  });
});
