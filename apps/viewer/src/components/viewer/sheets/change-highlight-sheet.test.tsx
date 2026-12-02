/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #972: the elements WHATCHANGED found changed are drawn in red on the sheet in the app, and in no print: not the SVG, the
 * print document (what the PDF is made from), the DXF, nor the engine's own SVG and DXF (`ifcsheet build`, MCP). The sheet
 * is mounted with and without the highlight and what leaves the app is compared.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { exportSvg, sheetGraphic, sheetGraphicToDxf } from '@bimvoice/ifcsheet/headless';
import { cleanup, render } from '@/test/render.js';
import { fixtureModel, fixtureModels } from '@/test/store-fixture.js';
import { resetProject, projectDocument, useProjectStore } from '@/project/project-store';
import type { DraftLayer } from '@/drafting/types';
import type { ProjectSheet, ProjectView, SheetViewport } from '@/project/types';
import { useViewerStore } from '@/store';
import { useWhatChanged } from '@/whatchanged/baseline';
import { clearHighlight, setChangeMarking, setHighlight, showHighlight } from '@/whatchanged/marking';
import { SheetPaper } from './SheetPaper';
import { sheetDxf } from './sheet-dxf';
import { sheetPrintHtml, sheetSvgText } from './sheet-export';

const layers: DraftLayer[] = [{ id: '0', name: '0', color: '#18181b', visible: true, locked: false }];
const baseView = { id: 'v1', name: 'Plan', kind: 'plan', createdAt: 0, level: { name: 'L', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView;
const vp: SheetViewport = { id: 'a', viewId: 'v1', x: 150, y: 100, scale: 100, width: 200, height: 150, center: { x: 5, y: 5 } };
const sheet = { id: 's1', number: 'A-101', name: 'Plans', createdAt: 1, paper: 'A3', orientation: 'landscape', titleBlock: {}, viewports: [vp] } as ProjectSheet;
const square = (x: number, y: number) => ({ outer: [{ x, y }, { x: x + 2, y }, { x: x + 2, y: y + 2 }, { x, y: y + 2 }], holes: [] });
/** Two walls in the drawing: entity 5 (the changed one, GlobalId G5) and entity 6 (G6, unchanged). */
const drawing = {
  bounds: { min: { x: 0, y: 0 }, max: { x: 10, y: 10 } }, config: { plane: { axis: 'y' } }, lines: [],
  cutPolygons: [{ entityId: 5, ifcType: 'IfcWall', polygon: square(1, 1), isOpen: false }, { entityId: 6, ifcType: 'IfcWall', polygon: square(6, 6), isOpen: false }],
} as unknown as Drawing2D;

beforeEach(() => {
  resetProject();
  useProjectStore.setState({ views: [baseView], sheets: [sheet] });
  useViewerStore.setState({ ...fixtureModels({ ...fixtureModel('m', { entities: [{ expressId: 5, type: 'IfcWall', globalId: 'G5' }, { expressId: 6, type: 'IfcWall', globalId: 'G6' }] }), maxExpressId: 100 }) });
  useWhatChanged.setState({ highlightGuids: new Set<string>(), highlightShown: true });
});
afterEach(cleanup);

function mount(): SVGSVGElement {
  const view = useProjectStore.getState().views[0];
  const ui = render(<SheetPaper sheet={sheet} projectName="P" layers={layers} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} content={() => ({ view, drawing, drafts: [] })} />);
  return ui.querySelector('svg') as unknown as SVGSVGElement;
}

/** Everything that leaves the app for this sheet, as text. */
function printed(): { svg: string; print: string; dxf: string } {
  const svg = mount();
  const out = { svg: sheetSvgText(svg, sheet), print: sheetPrintHtml(svg, sheet), dxf: Buffer.from(sheetDxf(svg, sheet)).toString('latin1') };
  cleanup();
  return out;
}

describe('the highlight on a sheet in the app (#972)', () => {
  it('draws the changed element in red and not the one that did not change', () => {
    setHighlight(['G5']);
    const svg = mount();
    const group = svg.querySelector('[data-change-highlight]');
    assert.ok(group, 'the highlight is on the sheet');
    const d = group.querySelector('path')?.getAttribute('d') ?? '';
    assert.equal((d.match(/M/g) ?? []).length, 1, `one outline, the changed wall's: ${d}`);
    assert.match(group.querySelector('path')?.getAttribute('stroke') ?? '', /#dc2626/i);
  });

  it('is gone while hidden or cleared, and for a changed element the drawing does not show', () => {
    setHighlight(['G5']);
    showHighlight(false);
    assert.equal(mount().querySelector('[data-change-highlight]'), null);
    cleanup();
    showHighlight(true);
    clearHighlight();
    assert.equal(mount().querySelector('[data-change-highlight]'), null);
    cleanup();
    setHighlight(['G9']);
    assert.equal(mount().querySelector('[data-change-highlight]'), null);
  });
});

describe('what leaves the app is the same with and without the highlight (#972)', () => {
  it('leaves it out of the SVG, the print document the PDF is made from, and the DXF', () => {
    const without = printed();
    setChangeMarking('highlight');
    setHighlight(['G5']);
    const live = mount();
    assert.ok(live.querySelector('[data-change-highlight]'), 'it is on screen while the sheet is exported');
    cleanup();
    const withIt = printed();
    assert.ok(!withIt.svg.includes('data-change-highlight') && !withIt.print.includes('data-change-highlight'));
    assert.equal(withIt.svg, without.svg);
    assert.equal(withIt.print, without.print);
    assert.equal(withIt.dxf, without.dxf);
  });

  it('is not in the engine\'s own SVG and DXF, which the command line and MCP print with', () => {
    const doc = () => ({ ...projectDocument(), views: [baseView], sheets: [sheet] });
    const engine = () => {
      const graphic = sheetGraphic(sheet, doc(), new Map([['v1', drawing]]), null, new Map(), (id) => (id === 5 ? 'G5' : id === 6 ? 'G6' : undefined));
      return { svg: exportSvg(graphic), dxf: Buffer.from(sheetGraphicToDxf(graphic)).toString('latin1') };
    };
    const without = engine();
    setChangeMarking('highlight');
    setHighlight(['G5']);
    const withIt = engine();
    assert.ok(withIt.svg.length > 1000, 'the engine drew the sheet');
    assert.equal(withIt.svg, without.svg);
    assert.equal(withIt.dxf, without.dxf);
  });
});
