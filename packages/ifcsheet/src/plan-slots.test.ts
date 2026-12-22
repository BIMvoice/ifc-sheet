/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A plan much smaller than the building gets a slot sized to what it draws, shared by the plans of its sheet (decided
 * 2026-12-18; a sample model's upper floors drew 18 to 20 m in a 43 m slot). Only the slots tighten: scale, paper and sheets stay.
 */

import { describe, expect, it } from 'vitest';
import type { ProjectSheet, ProjectView } from './document.js';
import { buildDrawingSet, viewCentre, viewExtent, type ModelExtent } from './drawing-set.js';
import { SLOT_MARGIN_M, awaitsPlanSlots, drawnBoundsOf, withPlanSlots, type DrawnBounds } from './plan-slots.js';
import { readSheet } from './set-read.js';
import { relaySheet, sheetIsAsLaid } from './sheet-relayout.js';
import { viewportRoom } from './viewport-room.js';

const plan = (id: string, elevationM: number): ProjectView => ({ id, name: id, createdAt: 0, kind: 'plan', level: { name: id, elevation: elevationM, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView);
// A building 40 m by 20 m on plan: two plans side by side on one sheet.
const extent: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 40, y: 6, z: 20 } };
const views = [plan('p0', 0), plan('p1', 3)];
const [sheet] = buildDrawingSet({ views, extent });
const box = (x0: number, y0: number, x1: number, y1: number): DrawnBounds => ({ min: { x: x0, y: y0 }, max: { x: x1, y: y1 } });
const sized = (s: ProjectSheet, bounds: Record<string, DrawnBounds>) => withPlanSlots(s, views, extent, (id) => bounds[id]);
const vpsOf = (s: ProjectSheet) => s.viewports ?? [];

describe('plan slots sized to what the plans draw', () => {
  it('premise: one sheet with both plans, each in a 40 x 20 m slot centred on the building', () => {
    expect(vpsOf(sheet).map((vp) => vp.viewId)).toEqual(['p0', 'p1']);
    expect(viewExtent(views[0], extent)).toEqual({ w: 40, h: 20 });
    expect(viewCentre(views[0], extent)).toEqual({ x: 20, y: 10 });
  });

  // The floors draw 18 m and 14 m wide, both in the west half; the lower one the whole depth.
  const tight = sized(sheet, { p0: box(2, 0, 20, 20), p1: box(4, 2, 18, 18) });

  it('gives both plans one room, the box their drawings fill plus the margin, and one centre', () => {
    const [a, b] = vpsOf(tight);
    expect(a.room).toEqual({ w: 18 + 2 * SLOT_MARGIN_M, h: 20 });
    expect(b.room).toEqual(a.room);
    expect(a.center).toEqual({ x: 11, y: 10 });
    expect(b.center).toEqual(a.center);
  });

  it('keeps the scale and the sheet, and the plans apart', () => {
    const [a, b] = vpsOf(tight);
    const [a0, b0] = vpsOf(sheet);
    expect([a.scale, b.scale]).toEqual([a0.scale, b0.scale]);
    expect(tight.paper).toBe(sheet.paper);
    // Stacked before (two 40 m slots are too wide for a row); side by side now, each room clear of the other.
    const k = 1000 / a.scale;
    expect(Math.abs(b.x - a.x) >= a.room!.w * k || Math.abs(b.y - a.y) >= a.room!.h * k).toBe(true);
  });

  it('clips each drawing to its room, which holds the drawing', () => {
    const [a] = vpsOf(tight);
    const room = viewportRoom(a, views[0], { bounds: box(2, 0, 20, 20), config: { plane: { axis: 'y' } } } as never, extent, undefined);
    const k = 1000 / a.scale;
    expect(room.box?.w).toBeCloseTo(20 * k);
    const at = room.at!;
    for (const p of [{ x: 2, y: 0 }, { x: 20, y: 20 }]) {
      const q = at(p);
      expect(q.x).toBeGreaterThanOrEqual(room.box!.x);
      expect(q.x).toBeLessThanOrEqual(room.box!.x + room.box!.w);
    }
  });

  it('stands as laid afterwards, and is not sized twice', () => {
    expect(sheetIsAsLaid(tight, views, extent)).toBe(true);
    expect(sized(tight, { p0: box(5, 5, 6, 6), p1: box(5, 5, 6, 6) })).toBe(tight);
  });

  it('leaves plans that fill their slot as they are', () => {
    expect(sized(sheet, { p0: box(0, 0, 40, 20), p1: box(1, 1, 39, 19) })).toBe(sheet);
  });

  it('leaves a sheet arranged by hand, and one whose drawing is not there yet', () => {
    const moved = { ...sheet, viewports: vpsOf(sheet).map((vp, i) => (i === 0 ? { ...vp, x: vp.x + 20 } : vp)) };
    expect(sized(moved, { p0: box(2, 0, 20, 20), p1: box(4, 2, 18, 18) })).toBe(moved);
    expect(sized(sheet, { p0: box(2, 0, 20, 20) })).toBe(sheet);
  });

  it('keeps its room and centre when the sheet is laid again at another scale, and reads them back from the file', () => {
    const again = relaySheet(tight, views, extent, 200);
    expect(again?.viewports.map((vp) => vp.room)).toEqual(vpsOf(tight).map((vp) => vp.room));
    expect(again?.viewports.map((vp) => vp.center)).toEqual(vpsOf(tight).map((vp) => vp.center));
    const read = readSheet(JSON.parse(JSON.stringify(tight)), 'sheet');
    expect(vpsOf(read).map((vp) => vp.room)).toEqual(vpsOf(tight).map((vp) => vp.room));
  });

  it('measures a drawing on its lines and faces, not its stored bounds', () => {
    const line = (x0: number, y0: number, x1: number, y1: number) => ({ line: { start: { x: x0, y: y0 }, end: { x: x1, y: y1 } } });
    const drawing = { bounds: box(0, 0, 1, 1), lines: [line(-3, 2, 5, 2)], cutPolygons: [{ polygon: { outer: [{ x: 0, y: -4 }, { x: 1, y: 6 }], holes: [] } }], projectionPolygons: [] };
    expect(drawnBoundsOf(drawing as never)).toEqual(box(-3, -4, 5, 6));
    expect(drawnBoundsOf({ lines: [], cutPolygons: [], projectionPolygons: [] } as never)).toBeNull();
  });

  it('holds an unsized sheet until every plan is drawn, then never again', () => {
    expect(awaitsPlanSlots(sheet, views, extent, (id) => id === 'p0')).toBe(true);
    expect(awaitsPlanSlots(sheet, views, extent, () => true)).toBe(false);
    expect(awaitsPlanSlots(tight, views, extent, () => false)).toBe(false);
  });
});
