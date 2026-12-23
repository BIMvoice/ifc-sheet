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
import { patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectSheet, ProjectView, SheetViewport } from '@/project/types';
import { SheetCanvas } from './SheetCanvas.js';
import { useSheetContent, type SheetContent } from '../sheets/useSheetContent.js';

/**
 * A click, a double-click and an Alt + wheel turn on a plan's edge find the plan while it is being drawn again.
 *
 * Redrawn (its cut height changed), a plan has no drawing in hand, and its box fell back to 120 × 80 mm about
 * its centre: a turn 75 mm from the centre of a 180 mm wide plan went past it. Of four quick turns, two were
 * lost (the e2e spec plan-cut-height-drag-451, 2026-12-23).
 *
 * The layout stub makes the canvas 1280 x 800: an A2 sheet fits at K px per mm (as in SheetCanvas.arrange.test.tsx).
 */

const plan = (id: string): ProjectView => ({ id, kind: 'plan', name: id, createdAt: 0, level: { name: id, elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 });
const vp = (id: string, viewId: string, x: number): SheetViewport => ({ id, viewId, x, y: 210, scale: 100, width: 0, height: 0, center: null });
const K = 776 / 420;
const X0 = (1280 - 594 * K) / 2;
const Y0 = 12;
const at = (x: number, y: number) => ({ clientX: X0 + x * K, clientY: Y0 + y * K });
// 18 m by 14 m: at 1:100 a box 180 mm wide.
const floor = {
  bounds: { min: { x: 0, y: 0 }, max: { x: 18, y: 14 } },
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 1 },
  lines: [],
  cutPolygons: [{ polygon: { outer: [{ x: 0, y: 0 }, { x: 18, y: 0 }, { x: 18, y: 14 }, { x: 0, y: 14 }], holes: [] }, entityId: 3, ifcType: 'IfcSlab', modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;

let chosen: string | null = null;
let opened: string[] = [];
let nudged: string[] = [];
let boxOf: SheetContent['boxOf'] = () => { throw new Error('the sheet is not mounted'); };
function Harness() {
  const sheet = useProjectStore((s) => s.sheets[0]);
  const content = useSheetContent(sheet);
  boxOf = content.boxOf;
  return <SheetCanvas sheet={sheet} sheetContent={content} chosenId={chosen} onChoose={(id) => { chosen = id; }} onOpen={(v) => { opened.push(v.id); }} onNudge={(v) => { nudged.push(v.id); }} fitKey={0} />;
}
const canvas = (ui: HTMLElement) => {
  const el = ui.querySelector<HTMLElement>('[data-sheet-canvas]');
  assert.ok(el);
  return el;
};
/**
 * An Alt + wheel turn at `p`. happy-dom's `WheelEvent` keeps only the deltas of its init, so `altKey` and the
 * position are defined on the event, as a browser supplies them (as in useMouseControls.wheelZoom.test.tsx).
 */
const altWheel = (p: { clientX: number; clientY: number }): WheelEvent => {
  const e = new window.WheelEvent('wheel', { deltaY: -100, deltaMode: 0, bubbles: true, cancelable: true });
  Object.defineProperties(e, {
    altKey: { value: true, configurable: true },
    clientX: { value: p.clientX, configurable: true },
    clientY: { value: p.clientY, configurable: true },
  });
  return e as unknown as WheelEvent;
};
const second = (): SheetViewport => {
  const found = useProjectStore.getState().sheets[0]?.viewports?.find((v) => v.id === 'b');
  assert.ok(found);
  return found;
};

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: {} });
  chosen = null;
  opened = [];
  nudged = [];
  const sheet: ProjectSheet = { id: 's', number: 'A-101', name: 'Plans', createdAt: 0, paper: 'A2', orientation: 'landscape', viewports: [vp('a', 'p0', 150), vp('b', 'p1', 430)] };
  useProjectStore.setState({ views: [plan('p0'), plan('p1')], sheets: [sheet] });
  patchViewDrawing('p0', { status: 'ready', drawing: floor });
  patchViewDrawing('p1', { status: 'ready', drawing: floor });
});
afterEach(() => cleanup());

describe('a plan being drawn again, on a stepped-into sheet', () => {
  it('a click, a double-click and Alt + wheel turns on its edge all reach it', () => {
    const ui = render(<Harness />);
    const drawn = boxOf(second());
    assert.ok(drawn.width / 2 > 75, `the plan is wider than 150 mm: ${JSON.stringify(drawn)}`);

    // Its cut height changed: the second plan is drawn again.
    act(() => patchViewDrawing('p1', { status: 'generating', drawing: null }));
    const edge = at(430 + 70, 210); // 70 mm right of its centre: inside its 180 mm, outside a 120 mm stand-in
    const el = canvas(ui);

    act(() => { el.dispatchEvent(new window.PointerEvent('pointerdown', { ...edge, bubbles: true, button: 0, pointerId: 1 })); });
    act(() => { el.dispatchEvent(new window.PointerEvent('pointerup', { ...edge, bubbles: true, button: 0, pointerId: 1 })); });
    assert.equal(chosen, 'b', 'a click on its edge chooses it');

    act(() => { el.dispatchEvent(new window.MouseEvent('dblclick', { ...edge, bubbles: true, button: 0 })); });
    assert.deepEqual(opened, ['b'], 'a double-click on its edge opens it');

    for (let i = 0; i < 4; i++) act(() => { el.dispatchEvent(altWheel(edge)); });
    assert.deepEqual(nudged, ['b', 'b', 'b', 'b'], 'each of four quick Alt + wheel turns steps it');
  });
});
