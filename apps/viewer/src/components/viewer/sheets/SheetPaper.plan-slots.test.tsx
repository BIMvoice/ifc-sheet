/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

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
import type { ProjectView } from '@/project/types';
import { SheetPaper } from './SheetPaper';
import { useSheetContent } from './useSheetContent';

/**
 * A sheet of plans in the app is sized to what its plans draw (`plan-slots.ts`, decided 2026-12-18) without moving in front
 * of the person: no plan is shown until all of the sheet's are drawn, and the sized layout is what is shown then.
 */

const extent: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 40, y: 6, z: 20 } };
const plan = (id: string, elevation: number): ProjectView => ({ id, name: id, createdAt: 0, kind: 'plan', level: { name: id, elevation, storeyGlobalIds: [] }, cutHeight: 1.2 } as unknown as ProjectView);
const views = [plan('p0', 0), plan('p1', 3)];
// Floors 18 m and 14 m wide in the west half of a 40 m building.
const floor = (x0: number, y0: number, x1: number, y1: number) => ({
  bounds: { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } },
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 1 },
  lines: [],
  cutPolygons: [{ polygon: { outer: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], holes: [] }, entityId: 3, ifcType: 'IfcSlab', modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D);

function Sheet() {
  const s = useProjectStore((st) => st.sheets[0]);
  const { content } = useSheetContent(s);
  return <SheetPaper sheet={s} projectName="House" content={content} layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />;
}

/** The drawn paths of each plan's viewport, by view. */
function drawnPaths(ui: HTMLElement): number[] {
  const vps = useProjectStore.getState().sheets[0].viewports ?? [];
  return vps.map((vp) => ui.querySelectorAll(`g[data-viewport-id="${vp.id}"] g[clip-path] path`).length);
}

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

describe('a sheet of plans sized to what they draw, in the app', () => {
  it('shows no plan while one is still being drawn, then every plan in its sized slot', () => {
    patchViewDrawing('p0', { status: 'ready', drawing: floor(2, 0, 20, 20) });
    patchViewDrawing('p1', { status: 'generating', drawing: null });
    const ui = render(<Sheet />);
    assert.deepEqual(drawnPaths(ui), [0, 0], 'the plan already drawn waits for the other');
    assert.equal(ui.querySelectorAll('[data-held-plans]').length, 1, 'one plain line says the plans are being drawn, not an empty page');
    assert.ok((useProjectStore.getState().sheets[0].viewports ?? []).every((vp) => !vp.room), 'not sized before both are in');

    act(() => patchViewDrawing('p1', { status: 'ready', drawing: floor(4, 2, 18, 18) }));
    const vps = useProjectStore.getState().sheets[0].viewports ?? [];
    assert.deepEqual(vps.map((vp) => vp.room), [{ w: 20, h: 20 }, { w: 20, h: 20 }], 'one room for both: what they draw, with its margin');
    assert.deepEqual(vps[0].center, vps[1].center, 'one centre, so the plans stay in line');
    assert.ok(drawnPaths(ui).every((n) => n > 0), 'both plans drawn once sized');
    assert.equal(ui.querySelectorAll('[data-held-plans]').length, 0, 'and the line is gone');
  });

  it('does not mark the project changed, and shows a plan whose drawing failed', () => {
    useProjectStore.setState({ dirty: false });
    patchViewDrawing('p0', { status: 'ready', drawing: floor(2, 0, 20, 20) });
    patchViewDrawing('p1', { status: 'error', drawing: null, error: 'failed' });
    const ui = render(<Sheet />);
    assert.ok(drawnPaths(ui)[0] > 0, 'a failed drawing does not hold the other back');
    assert.equal(useProjectStore.getState().dirty, false);
  });
});
