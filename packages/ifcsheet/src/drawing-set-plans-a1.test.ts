/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Plans print in pairs, but not at the price of A0 (decided 2026-12-18). BIMcollab's example building, 46.3 x 23.7 m: two plans
 * stacked need 583 mm of height where A1 has 524, so its whole set went on A0. Now each plan has an A1 sheet of its own at 1:100.
 */

import { describe, expect, it } from 'vitest';
import { buildDrawingSet, choosePaper, viewExtent, type ModelExtent } from './drawing-set.js';
import type { ElevationDirection, ProjectView } from './document.js';

const elevation = (direction: ElevationDirection): ProjectView => ({ id: direction, name: direction, createdAt: 0, kind: 'elevation', direction, planeOffset: 0 } as ProjectView);
const plan = (id: string, elevationM: number): ProjectView => ({ id, name: id, createdAt: 0, kind: 'plan', level: { name: id, elevation: elevationM, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView);
const views = [plan('p0', 0), plan('p1', 3), plan('p2', 6), ...(['south', 'north', 'east', 'west'] as const).map(elevation)];
const plansOf = (sheets: ReturnType<typeof buildDrawingSet>) => sheets.filter((s) => s.series === 'plans');

describe('plans one per A1 sheet rather than in pairs on A0', () => {
  // The footprint of BIMcollab's example building (x by z), 9 m tall.
  const bimcollab: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 46.3, y: 9, z: 23.7 } };

  it('premise: two plans need A0, one fits A1', () => {
    const sizes = views.slice(0, 2).map((v) => viewExtent(v, bimcollab));
    expect(choosePaper([sizes]).paper).toBe('A0');
    expect(choosePaper([[sizes[0]]]).paper).not.toBe('A0');
  });

  const sheets = buildDrawingSet({ views, extent: bimcollab });

  it('puts the set on A1, each plan on a sheet of its own at 1:100', () => {
    expect(sheets.map((s) => s.paper)).toEqual(sheets.map(() => 'A1'));
    expect(plansOf(sheets).map((s) => (s.viewports ?? []).length)).toEqual([1, 1, 1]);
    expect(plansOf(sheets).flatMap((s) => s.viewports ?? []).every((vp) => vp.scale === 100)).toBe(true);
  });

  it('numbers and names the plan sheets one by one', () => {
    expect(new Set(sheets.map((s) => s.number)).size).toBe(sheets.length);
    expect(plansOf(sheets).map((s) => s.name)).toEqual(['Floor plans 1', 'Floor plans 2', 'Floor plans 3']);
  });

  it('keeps plans in pairs on A0 when one alone does not reach 1:100 on A1 either', () => {
    // 85 m long: one plan is 850 mm at 1:100, wider than A1's drawing area; two stacked fit A0.
    const huge: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 85, y: 9, z: 25 } };
    const built = buildDrawingSet({ views, extent: huge });
    expect(built.every((s) => s.paper === 'A0')).toBe(true);
    expect(plansOf(built).map((s) => (s.viewports ?? []).length)).toEqual([2, 1]);
  });
});
