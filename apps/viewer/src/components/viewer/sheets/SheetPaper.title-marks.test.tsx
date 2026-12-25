/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@/test/render.js';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { DraftEntity } from '@/drafting/types';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { viewTitleLayout } from '@bimvoice/ifcsheet';
import { SheetPaper } from './SheetPaper';

/**
 * #557: a view's title moves down under the label of an elevation or section mark that stands under the drawing, by the rule the engine's
 * PDF uses (`viewTitleLayout`). The engine side is pinned on the sample building in `packages/ifcsheet/src/title-clear.test.ts`.
 */

afterEach(() => cleanup());

const sheet: ProjectSheet = { id: 's', number: 'A-901', name: 'Plans', createdAt: 0, viewports: [{ id: 'v', viewId: 'none', center: null, x: 100, y: 100, width: 120, height: 80, scale: 100 }] };
const titleOf = (markBoxes: readonly { min: { x: number; y: number }; max: { x: number; y: number } }[]): number => {
  const ui = render(
    <SheetPaper sheet={sheet} projectName="House" content={() => ({ view: undefined, drawing: null, drafts: [], drawingNumber: 'A-12', markBoxes })} layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />,
  );
  const title = [...ui.querySelectorAll('text[data-dxf-layer="VIEWPORT-LABELS"]')].find((t) => t.textContent?.includes('?'));
  assert.ok(title, 'the title is printed');
  const y = Number(title.getAttribute('y'));
  cleanup();
  return y;
};

describe('the view title on the sheet, with a mark under the drawing', () => {
  // 1:100 puts the drawing's metres at 10 mm each about the viewport's centre (100, 100): this box is x 50..70, y 142..145 mm.
  const mark = { min: { x: -5, y: 4.2 }, max: { x: -3, y: 4.5 } };

  it('stays where viewTitleLayout puts it with no marks', () => {
    assert.equal(titleOf([]), viewTitleLayout({ x: 40, y: 60, w: 120, h: 80 }, 3.5, 'A-12').baseline);
  });

  it('moves down under the mark, as viewTitleLayout does for the same box', () => {
    const marked = { x0: 50, x1: 70, y0: 142, y1: 145 };
    const expected = viewTitleLayout({ x: 40, y: 60, w: 120, h: 80 }, 3.5, 'A-12', { text: '? 1:100', marks: [marked] }).baseline;
    const y = titleOf([mark]);
    assert.ok(y - 3.5 >= 145 + 1 - 1e-9, `the title's top (${y - 3.5}) is under the mark's bottom (145)`);
    assert.ok(Math.abs(y - expected) < 0.01, `${y} is ${expected}`);
  });
});

/** A dimension string under a plan 6 m by 4 m, 1.5 m below its lower wall. On the paper, 1:100, the plan is x 70..130, y 80..120 mm, its string 135 mm down. */
describe('the view title on the sheet, with a dimension string under the drawing', () => {
  const box = { min: { x: -3, y: -2 }, max: { x: 3, y: 2 } };
  const view = { id: 'p', kind: 'plan', name: 'Parter', createdAt: 0, scale: 100, cutHeight: 1.2, level: { name: 'Parter', elevation: 0, storeyGlobalIds: [] } } as unknown as ProjectView;
  const drawing = {
    bounds: box, config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 100 },
    lines: [{ line: { start: { x: -3, y: 2 }, end: { x: 3, y: 2 } }, category: 'cut', visibility: 'visible', entityId: 1, ifcType: 'IfcWall', modelIndex: 0, depth: 0 }], cutPolygons: [], projectionPolygons: [],
    stats: { cutLineCount: 1, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
  } as unknown as Drawing2D;
  const string: DraftEntity = { id: 'd', viewId: 'p', layerId: 'l', shape: { type: 'dimension', variant: 'linear', a: { x: -3, y: 2 }, b: { x: 3, y: 2 }, at: { x: 0, y: 3.5 }, height: 0.25 }, params: {} };
  const titleY = (drafts: DraftEntity[], visible = true, height = 80): number => {
    const own: ProjectSheet = { ...sheet, viewports: [{ id: 'v', viewId: 'p', center: null, x: 100, y: 100, width: 120, height, scale: 100 }] };
    const ui = render(<SheetPaper sheet={own} projectName="House" content={() => ({ view, drawing, drafts, drawingNumber: '1' })} layers={[{ id: 'l', name: 'Dimensions', color: '#000', visible, locked: false } as never]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />);
    const title = [...ui.querySelectorAll('text[data-dxf-layer="VIEWPORT-LABELS"]')].find((t) => t.textContent?.includes('Parter'));
    assert.ok(title, 'the title is printed');
    return Number(title.getAttribute('y'));
  };

  it('moves under the string, and stays by the drawing when the string is on a hidden layer and under what the crop leaves of it', () => {
    const bare = titleY([]);
    assert.ok(bare < 130, `the title alone (${bare}) stands just under the drawing (120)`);
    const under = titleY([string]);
    assert.ok(under - 3.5 >= 135 + 1 - 1e-9, `the title's top (${under - 3.5}) is under the string (135)`);
    assert.equal(titleY([string], false), bare);
    // Cropped 25 mm under the centre, the string's extension lines still print down to the crop at 125 mm: the title is under that part alone.
    assert.equal(titleY([string], true, 50), 125 + 1 + 3.5);
  });
});
