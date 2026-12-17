/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 reprint, 2026-12-17: C20's and rvt01's two 43 m plans side by side needed 955 mm of A1's 821, so both sets
 * went to A0 with every sheet mostly empty. A pair that does not fit side by side is stacked when that fits, before a larger
 * paper, and never to draw it finer than 1:100.
 */

import { describe, expect, it } from 'vitest';
import { buildDrawingSet, drawingArea, rowFit, TITLE_ROOM_MM, type ModelExtent } from './drawing-set.js';
import type { ProjectView } from './document.js';

const plan = (id: string, elevationM: number): ProjectView => ({ id, name: id, createdAt: 0, kind: 'plan', level: { name: id, elevation: elevationM, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView);
const views = [plan('p0', 0), plan('p1', 3)];
// C20-Institute-Var-2's footprint: 44.0 x 19.0 m.
const c20: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 44, y: 15.3, z: 19 } };
const pair = [{ w: 44, h: 19 }, { w: 44, h: 19 }];

describe('a pair too wide to sit side by side is stacked before it takes a larger paper', () => {
  it('stacks two 44 x 19 m plans on A1 at 1:100, where side by side they need 955 mm of its 821', () => {
    expect(drawingArea('A1').w).toBeLessThan(2 * 440 + 3 * 25);
    expect(rowFit(pair, drawingArea('A1'), 100)?.arrangement).toBe('column');
  });

  it('keeps a pair that fits side by side side by side', () => {
    expect(rowFit(pair, drawingArea('A0'), 100)?.arrangement).toBe('row');
  });

  it('puts the set on A1, the plans one above the other inside the drawing area', () => {
    const sheet = buildDrawingSet({ views, extent: c20 })[0];
    expect(sheet.paper).toBe('A1');
    const [a, b] = sheet.viewports ?? [];
    expect([a.scale, b.scale]).toEqual([100, 100]);
    expect(a.x).toBeCloseTo(b.x, 6);
    // 190 mm drawings: the second starts below the first and its title.
    expect(b.y - a.y).toBeGreaterThanOrEqual(190 + TITLE_ROOM_MM + 15);
    const area = drawingArea(sheet);
    expect(a.y - 95).toBeGreaterThanOrEqual(area.y);
    expect(b.y + 95 + TITLE_ROOM_MM).toBeLessThanOrEqual(area.y + area.h);
    expect(a.x - 220).toBeGreaterThanOrEqual(area.x);
    expect(a.x + 220).toBeLessThanOrEqual(area.x + area.w);
  });

  it('does not stack a pair to draw it finer than 1:100', () => {
    // Two 12 x 3 m plans: 555 mm side by side at 1:50 on A3's 400, but 219 mm stacked in its 227.
    const small = [{ w: 12, h: 3 }, { w: 12, h: 3 }];
    expect(rowFit(small, drawingArea('A3'), 50)).toBeNull();
    expect(rowFit(small, drawingArea('A3'), 100)?.arrangement).toBe('row');
  });

  it('does not stack a single drawing', () => {
    expect(rowFit([{ w: 90, h: 19 }], drawingArea('A1'), 100)).toBeNull();
  });
});
