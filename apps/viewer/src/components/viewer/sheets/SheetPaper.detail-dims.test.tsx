/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { cleanup, render } from '@/test/render.js';
import type { DraftEntity } from '@/drafting/types';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { pastCropBoxes } from './detail-dimensions';
import { SheetPaper } from './SheetPaper';

/**
 * A detail's crop stops its drawing, not its dimensions: the layer chain DIMALL puts beyond the edge the crop cuts a wall at (1:20 and
 * finer) is printed whole on the app's sheet, as on the engine's (`sheet-annotations.ts`), and the view's title keeps clear of it.
 * A drafted line of the detail is still cut by the crop.
 */

afterEach(() => cleanup());

const crop = { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } };
const detail = { id: 'd', kind: 'section', name: 'Detail 1', createdAt: 0, scale: 20, plane: { axis: 'front', offset: 0, flipped: false }, detail: { of: 's', ...crop, number: 1 } } as unknown as ProjectView;
const drawing = {
  bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
  config: { plane: { axis: 'z', position: 0, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 1 },
  lines: [], cutPolygons: [], projectionPolygons: [],
  stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;
// The chain under the wall's foot at y 0, its line 0.4 m below it: past the crop's bottom edge.
const chain: DraftEntity = { id: 'dim', viewId: 'd', layerId: 'l', shape: { type: 'dimension', variant: 'aligned', a: { x: 0.3, y: 0 }, b: { x: 0.6, y: 0 }, at: { x: 0.45, y: -0.4 }, height: 0.05 }, params: { dimAll: 'thickness:0,-1,0,-0.6@48|30,0|60,0' } };
const line: DraftEntity = { id: 'line', viewId: 'd', layerId: 'l', shape: { type: 'line', a: { x: 0.5, y: 0.5 }, b: { x: 0.5, y: -0.5 } }, params: {} };
const sheet: ProjectSheet = { id: 's1', number: 'D-001', name: 'Details', createdAt: 0, paper: 'A3', orientation: 'portrait', viewports: [{ id: 'vp', viewId: 'd', x: 148, y: 190, scale: 20, width: 0, height: 0, center: null }] };

describe('a detail\'s dimensions on the sheet', () => {
  it('print past the crop, outside the viewport\'s clip, and the title stands clear of them; a drafted line stays clipped', () => {
    const drafts = [chain, line];
    const ui = render(<SheetPaper sheet={sheet} projectName="House" content={() => ({ view: detail, drawing, drafts, drawingNumber: '1', markBoxes: pastCropBoxes(detail, drafts) })} layers={[{ id: 'l', name: 'Drafting', color: '#000', visible: true, locked: false } as never]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />);
    const clipped = ui.querySelector('[data-viewport-id="vp"] > g[clip-path]');
    assert.ok(clipped, 'the viewport clips its drawing');
    const viewport = ui.querySelector('[data-viewport-id="vp"]')!;
    const outside = [...viewport.children].filter((c) => c !== clipped && c.tagName.toLowerCase() === 'g' && c.querySelector('text'));
    assert.ok(outside.some((g) => g.textContent?.includes('0.30')), 'the chain\'s figure is printed outside the clip');
    assert.ok(!clipped.textContent?.includes('0.30'), 'the chain is not inside the clip');
    assert.ok(clipped.querySelector('path'), 'the drafted line is drawn inside the clip');
    // The title stands under the chain: 1:20 puts a metre at 50 mm, the crop's foot at y 190 + 25 = 215, the chain's line 20 mm below it.
    const title = [...ui.querySelectorAll('text[data-dxf-layer="VIEWPORT-LABELS"]')].find((t) => t.textContent?.includes('Detail 1'));
    assert.ok(title, 'the title is printed');
    assert.ok(Number(title.getAttribute('y')) - 3.5 >= 235 - 1e-6, `the title (${title.getAttribute('y')}) stands under the chain (235)`);
  });
});
