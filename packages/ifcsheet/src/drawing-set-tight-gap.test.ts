/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): a sample model's two 25.0 m plans needed 575 mm of A2's 574 mm drawing area at 1:100 with 25 mm gaps, so
 * its whole set went to A1, every sheet a tenth full. A row that misses by a little is laid out with tighter gaps, down to
 * 15 mm, before it takes a larger paper; the placement uses the gap the row was fitted with.
 */

import { describe, expect, it } from 'vitest';
import { buildDrawingSet, drawingArea, rowGap, type ModelExtent } from './drawing-set.js';
import { PLAN_MARK_ROOM_MM } from './row-fit.js';
import type { ProjectView } from './document.js';

const plan = (id: string, elevationM: number): ProjectView => ({ id, name: id, createdAt: 0, kind: 'plan', level: { name: id, elevation: elevationM, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView);
const views = [plan('p0', 0), plan('p1', 3)];
// 16 m deep, so a pair that misses side by side does not fit stacked either (row-fit.ts): these are about the gap.
const extentOf = (length: number): ModelExtent => ({ min: { x: 0, y: 0, z: 0 }, max: { x: length, y: 6, z: 16 } });
const plansSheet = (length: number) => buildDrawingSet({ views, extent: extentOf(length) })[0];

describe('a pair of plans that misses the smaller paper by a little (#557)', () => {
  it('fits A2 with 24 mm gaps instead of 25, where 25 mm would have taken the set to A1', () => {
    // Two 25 m plans at 1:100: 500 mm of drawing and three gaps in A2's 574 mm.
    expect(rowGap([{ w: 25, h: 16 }, { w: 25, h: 16 }], drawingArea('A2'), 100)).toBe(24);
    expect(plansSheet(25).paper).toBe('A2');
    expect(plansSheet(25).viewports?.map((vp) => vp.scale)).toEqual([100, 100]);
  });

  it('places the drawings 24 mm apart, inside the drawing area', () => {
    const [a, b] = plansSheet(25).viewports ?? [];
    expect(b.x - a.x).toBeCloseTo(250 + 24, 6);
    const area = drawingArea('A2');
    expect(a.x - 125).toBeGreaterThanOrEqual(area.x);
    expect(b.x + 125).toBeLessThanOrEqual(area.x + area.w);
  });

  it('keeps 25 mm where it fits, and takes the larger paper when even 15 mm does not', () => {
    const [a, b] = plansSheet(20).viewports ?? [];
    // 25 mm between them, and each plan's room for its marks (`PLAN_MARK_ROOM_MM`) where the paper has it.
    expect(b.x - a.x).toBeCloseTo(200 + 25 + 2 * PLAN_MARK_ROOM_MM, 6);
    // Two 27.5 m plans need 550 mm and three gaps: 8 mm each on A2, below the least gap.
    expect(rowGap([{ w: 27.5, h: 16 }, { w: 27.5, h: 16 }], drawingArea('A2'), 100)).toBeNull();
    expect(plansSheet(27.5).paper).toBe('A1');
  });

  it('does not tighten a row to draw it finer than 1:100', () => {
    // Two 8.5 m plans at 1:50 are 340 mm: 415 mm with three 25 mm gaps on A3's 400, 385 mm with 15 mm ones.
    expect(rowGap([{ w: 8.5, h: 4 }, { w: 8.5, h: 4 }], drawingArea('A3'), 50)).toBeNull();
    expect(rowGap([{ w: 8.5, h: 4 }, { w: 8.5, h: 4 }], drawingArea('A3'), 100)).toBe(25);
  });
});
