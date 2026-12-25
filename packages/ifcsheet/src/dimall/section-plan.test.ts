/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The heights DIMALL draws beside a whole section, on a small building of two storeys with a parapet. */

import { describe, expect, it } from 'vitest';
import type { DetailInputs } from './detail-plan.js';
import { planSectionDimensions, type SectionSettings } from './section-plan.js';
import type { PlanPart } from './types.js';

let id = 0;
const box = (kind: PlanPart['kind'], x0: number, x1: number, y0: number, y1: number): PlanPart => ({ id: ++id, kind, rings: [[{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]] });
/** Two storeys of 3.00, slabs of 0.20, a window in each left wall, a parapet to 6.80; no slab under the ground floor. */
const building = (): PlanPart[] => [
  box('wall', 0, 0.3, 0, 0.9), box('window', 0.1, 0.2, 0.9, 2.1), box('wall', 0, 0.3, 2.1, 3.9), box('window', 0.1, 0.2, 3.9, 5.1), box('wall', 0, 0.3, 5.1, 6.8),
  box('wall', 9.7, 10, 0, 6.8), box('wall', 5, 5.2, 0, 2.8), box('slab', 0.3, 9.7, 2.8, 3), box('slab', 0.3, 9.7, 5.8, 6),
];
const section = (over: Partial<DetailInputs> = {}): DetailInputs => ({ crop: { min: { x: -0.1, y: -0.3 }, max: { x: 10.1, y: 6.8 } }, kind: 'section', floors: [0, 3], up: 1, ...over });
const settings: SectionSettings = { paperUnit: 0.1, textHeight: 0.25 };
const spans = (parts: PlanPart[], s = section(), set = settings) => Object.fromEntries(planSectionDimensions(parts, s, set).strings.map((str) => [str.key.split(':')[0], str.points.slice(1).map((p, i) => +Math.abs(p.y - str.points[i].y).toFixed(2))]));
const sideOf = (s: DetailInputs, set: SectionSettings) => planSectionDimensions(building(), s, set).strings[0].outward.x;

describe('the heights of a section', () => {
  it('measures sills and heads, clear heights with the slabs, the parapet, and the whole height', () => {
    expect(spans(building())).toEqual({ sills: [0.9, 1.2, 0.9, 0.9, 1.2, 0.9, 0.8], clear: [2.8, 0.2, 2.8, 0.2, 0.8], height: [6.8] });
  });

  it('reads the same heights in a drawing whose y runs down', () => {
    const down = building().map((p) => ({ ...p, rings: p.rings.map((r) => r.map((q) => ({ x: q.x, y: -q.y }))) }));
    const s = section({ up: -1, floors: [0, -3], crop: { min: { x: -0.1, y: -6.8 }, max: { x: 10.1, y: 0.3 } } });
    expect(spans(down, s).clear).toEqual([0.8, 0.2, 2.8, 0.2, 2.8]);
  });

  it('counts a floor finish with its slab, and passes a thin membrane, a column and a stair landing by', () => {
    const parts = [...building(), box('filler', 0.3, 9.7, 3, 3.05), box('roof', 0.5, 9.5, 6.1, 6.14), box('filler', 1, 1.3, 0, 2.8), box('slab', 5.2, 6.5, 1.4, 1.6)];
    expect(spans(parts).clear).toEqual([2.8, 0.25, 2.75, 0.2, 0.8]);
  });

  it('has no sill string where the outer wall is cut at no opening', () => {
    expect(Object.keys(spans(building().filter((p) => p.kind !== 'window')))).toEqual(['clear', 'height']);
  });

  it('stands on the paper\'s left, or on the other side when the level marks are there', () => {
    expect(sideOf(section(), settings)).toBe(-1);
    expect(sideOf(section({ frame: { up: 1, right: -1 } }), settings)).toBe(1);
    expect(sideOf(section(), { ...settings, marks: [{ x: -2, y: 0 }] })).toBe(1);
  });

  it('stands beyond the tags beside the building', () => {
    const at = (clear: SectionSettings['clear']) => { const [str] = planSectionDimensions(building(), section(), { ...settings, clear }).strings; return { from: str.points[0].x, line: str.points[0].x - str.offset }; };
    expect(at([]).line).toBeCloseTo(-1.3, 9);
    const { from, line } = at([{ x0: -1.5, x1: -0.9, y0: 1.2, y1: 1.8 }]);
    expect(from, 'the extension lines start beyond the tag, not across it').toBeCloseTo(-1.5, 9);
    expect(line).toBeLessThan(-2);
  });

  it('takes the line that meets a roof slab whose underside is at the roof\'s level', () => {
    const parts = [...building().filter((p) => !p.rings[0].some((q) => q.y === 6)), box('slab', 2, 9.7, 6, 6.5)];
    expect(spans(parts, section({ floors: [0, 3, 6] })).clear).toEqual([2.8, 0.2, 3, 0.5, 0.3]);
  });

  it('ends at the ridge under a pitched roof', () => {
    const roof: PlanPart = { id: 999, kind: 'roof', rings: [[{ x: 0, y: 4 }, { x: 5, y: 7 }, { x: 5, y: 7.3 }, { x: 0, y: 4.3 }], [{ x: 10, y: 4 }, { x: 5, y: 7 }, { x: 5, y: 7.3 }, { x: 10, y: 4.3 }]] };
    const parts = [box('wall', 0, 0.3, 0, 4), box('wall', 9.7, 10, 0, 4), box('slab', 0.3, 9.7, 2.8, 3), roof];
    expect(spans(parts)).toEqual({ clear: [2.8, 0.2, 4.3], height: [7.3] });
  });

  it('starts at the lowest storey, not at the level of the footings', () => {
    expect(spans([...building(), box('slab', 0.3, 9.7, -0.2, 0)], section({ floors: [-1.25, 0, 3], crop: { min: { x: -0.1, y: -1.5 }, max: { x: 10.1, y: 6.8 } } })).clear).toEqual([2.8, 0.2, 2.8, 0.2, 0.8]);
  });

  it('measures from storey to storey in a model that has no slabs', () => {
    expect(spans(building().filter((p) => p.kind !== 'slab'))).toEqual({ sills: [0.9, 1.2, 0.9, 0.9, 1.2, 1.7], clear: [3, 3.8], height: [6.8] });
  });

  it('reads windows one over the other as one opening', () => {
    const stacked = [...building().filter((p) => p.kind !== 'window'), box('window', 0.1, 0.2, 0.9, 1.45), box('window', 0.1, 0.2, 1.52, 2.1)];
    expect(spans(stacked).sills).toEqual([0.9, 1.2, 0.9, 2.8 + 0.2, 0.8]);
  });

  it('stands beside the building, past its balcony but not past a terrace that runs on', () => {
    const at = (x: number) => planSectionDimensions(building(), section({ crop: { min: { x, y: -0.3 }, max: { x: 30, y: 6.8 } } }), settings).strings[0].points[0].x;
    expect(at(-1.5)).toBeCloseTo(-1.5, 9);
    expect(at(-12)).toBeCloseTo(0, 9);
  });

  it('says nothing without a storey level or a wall', () => {
    expect(spans(building(), section({ floors: [] }))).toEqual({});
    expect(spans(building().filter((p) => p.kind !== 'wall'))).toEqual({});
  });
});
