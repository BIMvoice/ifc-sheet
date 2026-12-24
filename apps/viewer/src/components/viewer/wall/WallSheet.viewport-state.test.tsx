/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { cleanup, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import { patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet, ProjectView, SheetViewport } from '@/project/types';
import { sheetDxf } from '../sheets/sheet-dxf.js';
import { sheetSvgText } from '../sheets/sheet-export.js';
import { WallSheet } from './WallSheet.js';

/**
 * A view that cannot be drawn says why on its viewport, and only there: the
 * overlay is screen-only, so the paper every export reads is the same with
 * and without it.
 */

const plan: ProjectView = { id: 'p', kind: 'plan', name: 'Ground', createdAt: 0, level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 };
const vp: SheetViewport = { id: 'vp', viewId: 'p', x: 150, y: 150, scale: 50, width: 0, height: 0, center: null };
const sheet: ProjectSheet = { id: 's', number: 'A-101', name: 'Plans', createdAt: 0, paper: 'A2', orientation: 'landscape', viewports: [vp] };
const REASON = 'This view cannot resolve: its level is not in the loaded models.';

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: {} });
  useProjectStore.setState({ views: [plan], sheets: [sheet] });
});
afterEach(() => cleanup());

const paper = (ui: HTMLElement) => {
  const svg = ui.querySelector<SVGSVGElement>('svg[data-sheet-id]');
  assert.ok(svg);
  return svg;
};

describe('the viewport state on a sheet', () => {
  it('shows the reason a view failed on its viewport', () => {
    const ui = render(<WallSheet sheet={sheet} width={1000} />);
    assert.equal(ui.querySelector('[data-viewport-overlay]'), null);
    act(() => patchViewDrawing('p', { status: 'error', error: REASON }));
    const overlay = ui.querySelector('[data-viewport-overlay="vp"]');
    assert.ok(overlay);
    assert.match(overlay.textContent ?? '', new RegExp(REASON.replace(/[.]/g, '\\.')));
    assert.equal(overlay.querySelector('[data-viewport-state]')?.getAttribute('data-viewport-state'), 'failed');
  });

  it('shows generating and an empty cut', () => {
    const ui = render(<WallSheet sheet={sheet} width={1000} />);
    act(() => patchViewDrawing('p', { status: 'generating', progress: 40, phase: 'Cutting' }));
    assert.match(ui.querySelector('[data-viewport-overlay]')?.textContent ?? '', /Cutting 40%/);
    act(() => patchViewDrawing('p', { status: 'ready', drawing: null }));
    assert.match(ui.querySelector('[data-viewport-overlay]')?.textContent ?? '', /Nothing is cut at this height/);
  });

  // PR #107 review: elevations and sections have no cut height, so their
  // empty drawing gets its own wording; a plan keeps the cut-height one.
  for (const view of [
    { id: 'e', kind: 'elevation', name: 'East', createdAt: 0, direction: 'east' },
    { id: 'x', kind: 'section', name: 'Section A', createdAt: 0, plane: { axis: 'front', offset: 0, flipped: false } },
  ] satisfies ProjectView[]) {
    it(`says nothing is seen, not nothing is cut, on an empty ${view.kind}`, () => {
      const onView: ProjectSheet = { ...sheet, viewports: [{ ...vp, viewId: view.id }] };
      useProjectStore.setState({ views: [plan, view], sheets: [onView] });
      const ui = render(<WallSheet sheet={onView} width={1000} />);
      act(() => patchViewDrawing(view.id, { status: 'ready', drawing: null }));
      const text = ui.querySelector('[data-viewport-overlay]')?.textContent ?? '';
      assert.match(text, /Nothing is seen in this view/);
      assert.doesNotMatch(text, /cut at this height/);
      assert.equal(ui.querySelector('[data-viewport-state]')?.getAttribute('data-viewport-state'), 'emptyView');
    });
  }

  it('says a foundation plan has nothing to draw, and nothing on one with an element', () => {
    const foundation: ProjectView = { ...plan, id: 'f', discipline: 'foundation' };
    const onView: ProjectSheet = { ...sheet, viewports: [{ ...vp, viewId: 'f' }] };
    useProjectStore.setState({ views: [foundation], sheets: [onView] });
    // A door is drawn by its symbol, so a discipline plan leaves its cut out; no model is loaded, so any other element is kept.
    const drawingOf = (ifcType: string) => ({
      config: { plane: { axis: 'y', position: 1, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 1 },
      bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } }, lines: [], projectionPolygons: [],
      cutPolygons: [{ polygon: { outer: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], holes: [] }, entityId: 3, ifcType, modelIndex: 0, isCut: true }],
      stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
    }) as unknown as Drawing2D;
    const ui = render(<WallSheet sheet={onView} width={1000} />);
    act(() => patchViewDrawing('f', { status: 'ready', drawing: drawingOf('IfcDoor') }));
    const note = ui.querySelector('[data-viewport-overlay] [data-empty-discipline]');
    assert.match(note?.textContent ?? '', /Nothing to draw here/);
    assert.ok(note?.closest('svg') === null, 'over the paper, not in it');
    act(() => patchViewDrawing('f', { status: 'ready', drawing: drawingOf('IfcFooting') }));
    assert.ok(ui.querySelector('[data-empty-discipline]') === null);
  });

  it('keeps every overlay out of the SVG and out of PDF and DXF', () => {
    const ui = render(<WallSheet sheet={sheet} width={1000} />);
    const before = { svg: sheetSvgText(paper(ui), sheet), dxf: sheetDxf(paper(ui), sheet) };
    act(() => patchViewDrawing('p', { status: 'error', error: REASON }));
    assert.ok(ui.querySelector('[data-viewport-overlay]'), 'the overlay is on screen');
    const svg = paper(ui);
    // ok(), not equal(): a failure would otherwise try to print a DOM node.
    assert.ok(svg.querySelector('[data-viewport-overlay], [data-viewport-state]') === null, 'no overlay inside the paper SVG');
    const text = sheetSvgText(svg, sheet);
    assert.ok(!text.includes('could not be made') && !text.includes('cannot resolve') && !text.includes('data-viewport-overlay') && !text.includes('data-viewport-state'));
    // Compared with ok(), not equal(): a mismatch would otherwise diff two whole sheets.
    assert.ok(text === before.svg, 'the SVG is the same with the failure shown');
    assert.ok(Buffer.from(sheetDxf(svg, sheet)).equals(Buffer.from(before.dxf)), 'the DXF is the same with the failure shown');
  });
});
