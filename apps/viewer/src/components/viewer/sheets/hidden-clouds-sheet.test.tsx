/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #970: a revision cloud the drawing hides is not on the sheet, in the SVG the PDF prints, or among the tagged
 * shapes the DXF is written from (`data-dxf-layer`); a shown one is in all three. The set exports of the command
 * line and MCP read the same list (`packages/ifcsheet/src/revision-cloud-hidden.test.ts`).
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { cleanup, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import { ALL_CLOUDS, setCloudsHidden, sheetCloudScope } from '@/project/revision-clouds';
import type { DraftLayer } from '@/drafting/types';
import type { ProjectSheet, ProjectView, SheetViewport } from '@/project/types';
import { cloudDraft } from '@/whatchanged/cloud';
import { SheetPaper } from './SheetPaper';
import { sheetSvgText } from './sheet-export';

const layers: DraftLayer[] = [{ id: '0', name: '0', color: '#18181b', visible: true, locked: false }, { id: 'revisions', name: 'Revisions', color: '#dc2626', visible: true, locked: false }];
const baseView = { id: 'v1', name: 'Plan', kind: 'plan', createdAt: 0, level: { name: 'L', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView;
const vp: SheetViewport = { id: 'a', viewId: 'v1', x: 150, y: 100, scale: 100, width: 200, height: 150, center: { x: 5, y: 5 } };
const sheet = { id: 's1', number: 'A-101', name: 'Plans', createdAt: 1, paper: 'A3', orientation: 'landscape', titleBlock: {}, viewports: [vp] } as ProjectSheet;
const wall = { bounds: { min: { x: 0, y: 0 }, max: { x: 10, y: 10 } }, config: { plane: { axis: 'y' } }, cutPolygons: [], lines: [] } as unknown as Drawing2D;
const cloud = cloudDraft('v1', { x0: 2, y0: 2, x1: 6, y1: 5 }, 0.1, { revision: 'whatchanged' });

beforeEach(() => {
  resetProject();
  useProjectStore.setState({ views: [baseView] });
});
afterEach(cleanup);

/** The sheet as it is drawn, and the SVG document it exports. */
function drawn(): { live: number; printed: number } {
  const view = useProjectStore.getState().views[0];
  const ui = render(<SheetPaper sheet={sheet} projectName="P" layers={layers} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} content={() => ({ view, drawing: wall, drafts: [cloud] })} />);
  const svg = ui.querySelector('svg') as unknown as SVGSVGElement;
  const tagged = (root: ParentNode) => root.querySelectorAll('[data-dxf-layer="Revisions"]').length;
  const doc = new DOMParser().parseFromString(sheetSvgText(svg, sheet).replace(/^<\?xml[^>]*>\s*/, ''), 'image/svg+xml');
  return { live: tagged(svg), printed: tagged(doc) };
}

const own = cloudDraft('s1', { x0: 20, y0: 20, x1: 60, y1: 50 }, 1, { revision: 'whatchanged' });

/** A cloud drawn on the sheet itself: live, and in the exported SVG. */
function drawnOnSheet(): { live: number; printed: number } {
  const s = useProjectStore.getState().sheets[0];
  const ui = render(<SheetPaper sheet={s} projectName="P" layers={layers} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} content={() => ({ view: undefined, drawing: null, drafts: [] })} sheetDrafts={[own]} />);
  const svg = ui.querySelector('svg') as unknown as SVGSVGElement;
  const tagged = (root: ParentNode) => root.querySelectorAll('[data-dxf-layer="Revisions"]').length;
  const doc = new DOMParser().parseFromString(sheetSvgText(svg, s).replace(/^<\?xml[^>]*>\s*/, ''), 'image/svg+xml');
  return { live: tagged(svg), printed: tagged(doc) };
}

describe('a cloud drawn on the sheet itself (#970 review)', () => {
  beforeEach(() => useProjectStore.setState({ sheets: [{ ...sheet, viewports: [] }] }));
  it('is drawn, printed and tagged until its sheet hides the clouds, then in none of them', () => {
    const shown = drawnOnSheet();
    assert.ok(shown.live > 0 && shown.printed > 0, `live ${shown.live}, printed ${shown.printed}`);
    cleanup();
    setCloudsHidden(sheetCloudScope('s1'), true);
    assert.deepEqual(drawnOnSheet(), { live: 0, printed: 0 });
  });
});

describe('a sheet with revision clouds (#970)', () => {
  it('draws, prints and tags a cloud while the drawing shows it', () => {
    const out = drawn();
    assert.ok(out.live > 0 && out.printed > 0, `live ${out.live}, printed ${out.printed}`);
  });

  it('leaves a hidden cloud out of the sheet, the printed SVG and the DXF tags', () => {
    setCloudsHidden(ALL_CLOUDS, true);
    assert.deepEqual(drawn(), { live: 0, printed: 0 });
  });
});
