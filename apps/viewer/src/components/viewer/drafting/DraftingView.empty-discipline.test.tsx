/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A discipline plan that draws no element of the model says why, on screen only. */
import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { cleanup, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import { patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import type { ProjectView } from '@/project/types';
import { DraftingView } from './DraftingView.js';

const plan = { id: 'p', kind: 'plan', name: 'Foundations', createdAt: 0, discipline: 'foundation', level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1 } satisfies ProjectView;

/** A drawing of one cut element. A door is drawn by its symbol, so a discipline plan leaves its cut out whatever the model. */
const drawingOf = (ifcType: string) => ({
  bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
  config: { plane: { axis: 'y', position: 1, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 1 },
  lines: [],
  cutPolygons: [{ polygon: { outer: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], holes: [] }, entityId: 3, ifcType, modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
}) as unknown as Drawing2D;

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: {} });
  useProjectStore.setState({ views: [plan] });
});
afterEach(() => cleanup());

const note = (ui: HTMLElement) => ui.querySelector('[data-drafting-canvas] [data-empty-discipline]');

describe('DraftingView with a discipline plan', () => {
  it('says why it is empty once the drawing is ready and every element in it is left out', () => {
    const ui = render(<DraftingView view={plan} />);
    act(() => patchViewDrawing('p', { status: 'generating' }));
    assert.equal(note(ui), null, 'nothing to say while drawing');
    act(() => patchViewDrawing('p', { status: 'ready', drawing: drawingOf('IfcDoor') }));
    assert.match(note(ui)?.textContent ?? '', /model has none of the elements it draws.*footings/);
    assert.equal(note(ui)?.closest('svg'), null, 'beside the paper, not in it');
  });

  it('says nothing when one element is drawn', () => {
    const ui = render(<DraftingView view={plan} />);
    // No model is loaded, so the filter cannot read this element and keeps it.
    act(() => patchViewDrawing('p', { status: 'ready', drawing: drawingOf('IfcFooting') }));
    assert.equal(note(ui), null);
  });
});
