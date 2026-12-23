/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A plan keeps its box on the sheet while the sheet's plans are redrawn.
 *
 * A changed cut height redraws the plan, and a sheet of plans shows none of
 * them until all are drawn again (`awaitsPlanSlots`). With no drawing in hand,
 * an auto-fit viewport's box fell back to 120 × 80 mm about its centre, so a
 * click or an Alt + wheel turn on the plan's edge went past it: of four quick
 * turns, two were lost (the e2e spec plan-cut-height-drag-451, 2026-12-23).
 * A plan not drawn yet (the sheet just opened) takes the box the model's extent
 * takes at its scale, and a new scale or a new cut leaves no box of the old one.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { buildDrawingSet, type ModelExtent } from '@bimvoice/ifcsheet';
import { cleanup, render } from '@/test/render.js';
import { patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import { publishSetExtent } from '@/project/set-extent';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectView, SheetViewport } from '@/project/types';
import { SheetPaper } from './SheetPaper';
import { estimatedBox } from '@/project/sheet-refit';
import { useSheetContent, type SheetContent } from './useSheetContent';

const extent: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 40, y: 6, z: 20 } };
const plan = (id: string, elevation: number): ProjectView => ({ id, name: id, createdAt: 0, kind: 'plan', level: { name: id, elevation, storeyGlobalIds: [] }, cutHeight: 1.2 } as unknown as ProjectView);
const views = [plan('p0', 0), plan('p1', 3)];
const floor = (x0: number, y0: number, x1: number, y1: number) => ({
  bounds: { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } },
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 1 },
  lines: [],
  cutPolygons: [{ polygon: { outer: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], holes: [] }, entityId: 3, ifcType: 'IfcSlab', modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D);

let boxOf: SheetContent['boxOf'] = () => { throw new Error('the sheet is not mounted'); };
function Sheet() {
  const s = useProjectStore((st) => st.sheets[0]);
  const sheetContent = useSheetContent(s);
  boxOf = sheetContent.boxOf;
  return <SheetPaper sheet={s} projectName="House" content={sheetContent.content} layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />;
}
const viewports = (): SheetViewport[] => useProjectStore.getState().sheets[0].viewports ?? [];
const boxes = () => viewports().map((vp) => boxOf(vp));
const STAND_IN = { width: 120, height: 80 };

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: {} });
  useProjectStore.setState({ views, sheets: buildDrawingSet({ views, extent }) });
  publishSetExtent(extent);
});
afterEach(() => {
  cleanup();
  publishSetExtent(null);
});

describe('a plan on a sheet while the sheet\'s plans are redrawn', () => {
  it('keeps the box it was drawn in, so a click or a wheel turn on its edge still finds it', () => {
    patchViewDrawing('p0', { status: 'ready', drawing: floor(2, 0, 20, 20) });
    patchViewDrawing('p1', { status: 'ready', drawing: floor(4, 2, 18, 18) });
    const ui = render(<Sheet />);
    const drawn = boxes();
    assert.ok(drawn.every((b) => b.width > STAND_IN.width && b.height > STAND_IN.height), `both plans are larger than the stand-in box: ${JSON.stringify(drawn)}`);

    // The second plan's cut height changed: it is being drawn again, and the sheet holds both.
    act(() => patchViewDrawing('p1', { status: 'generating', drawing: null }));
    assert.equal(ui.querySelectorAll('[data-held-plans]').length, 1, 'the sheet says its plans are being drawn');
    assert.deepEqual(boxes(), drawn, 'each plan keeps the box it was drawn in, not 120 × 80 mm about its centre');

    act(() => patchViewDrawing('p1', { status: 'ready', drawing: floor(4, 2, 18, 18) }));
    assert.equal(ui.querySelectorAll('[data-held-plans]').length, 0);
    assert.deepEqual(boxes(), drawn, 'and drawn again, the same box');
  });

  it('a plan never drawn takes the box the model takes at its scale, so the first click after opening the sheet finds it', () => {
    patchViewDrawing('p0', { status: 'ready', drawing: floor(2, 0, 20, 20) });
    patchViewDrawing('p1', { status: 'generating', drawing: null });
    render(<Sheet />);
    const estimated = viewports().map((vp) => estimatedBox(vp, views, extent));
    assert.deepEqual(boxes(), estimated);
    assert.ok(estimated.every((b) => b.width > STAND_IN.width && b.height > STAND_IN.height), `larger than the stand-in: ${JSON.stringify(estimated)}`);
  });

  it('leaves no stale box once drawn again: a new cut takes its new drawing\'s box, a new scale its own estimate until drawn', () => {
    patchViewDrawing('p0', { status: 'ready', drawing: floor(2, 0, 20, 20) });
    patchViewDrawing('p1', { status: 'ready', drawing: floor(4, 2, 18, 18) });
    render(<Sheet />);
    const before = boxes();

    // A new cut draws the second floor wider: once drawn, its box is the new drawing's, not the one kept meanwhile.
    act(() => patchViewDrawing('p1', { status: 'generating', drawing: null }));
    act(() => patchViewDrawing('p1', { status: 'ready', drawing: floor(4, 2, 38, 18) }));
    const recut = boxes();
    assert.ok(recut[1].width > before[1].width, `the wider drawing's box: ${before[1].width} -> ${recut[1].width}`);

    // A new scale: the box kept at 1:100 is not the plan's box at 1:200.
    const halved = (vps: SheetViewport[]) => vps.map((vp) => ({ ...vp, scale: vp.scale * 2 }));
    act(() => {
      patchViewDrawing('p1', { status: 'generating', drawing: null });
      useProjectStore.setState((st) => ({ sheets: [{ ...st.sheets[0], viewports: halved(st.sheets[0].viewports ?? []) }] }));
    });
    assert.deepEqual(boxOf(viewports()[1]), estimatedBox(viewports()[1], views, extent), 'held at a new scale: the estimate at that scale');
    act(() => patchViewDrawing('p1', { status: 'ready', drawing: floor(4, 2, 38, 18) }));
    assert.ok(Math.abs(boxOf(viewports()[1]).width - recut[1].width) > 1, 'drawn at the new scale: a box of its own, not the one kept at the old scale');
  });
});
