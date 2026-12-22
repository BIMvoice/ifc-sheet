/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The elevation marks of a crowded ground plan: a large model's plan hands the search thousands of boxes (every draft on
 * it), and the search tested each place a mark could slide to against every one of them, about 9 s of a 28-sheet set.
 * Only a box in the band a mark slides along can stop it, so the marks are placed testing those alone. The marks here
 * must stand exactly where the search over every box put them.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { tableMeasure } from '../dimall/measure.js';
import type { ProjectSheet, ProjectView, SheetViewport } from '../document.js';
import type { CrossRefBox } from './boxes.js';
import { elevationMarkDrafts } from './elevation-marks.js';

const DIRECTIONS = ['north', 'east', 'south', 'west'] as const;
const views = DIRECTIONS.map((direction): ProjectView => ({ id: `e-${direction}`, kind: 'elevation', name: direction, direction, createdAt: 0 } as ProjectView));
const vp = (id: string, viewId: string): SheetViewport => ({ id, viewId, x: 100, y: 100, scale: 100, width: 0, height: 0, center: null });
const sheets: ProjectSheet[] = [
  { id: 's-101', number: 'A-101', name: 'Plan', createdAt: 0, viewports: [vp('p', 'plan')] },
  { id: 's-201', number: 'A-201', name: 'Elevations', createdAt: 0, viewports: views.map((v, i) => vp(`v${i}`, v.id)) },
];
const bounds = { min: { x: 0, y: 0 }, max: { x: 40, y: 24 } };

/** A fixed scene: the same boxes every run (a linear congruential sequence), not `Math.random`. */
function crowd(count: number): CrossRefBox[] {
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const boxes: CrossRefBox[] = [];
  for (let i = 0; i < count; i++) {
    // Most inside the building, as a plan's own drafts are; some in the bands outside its sides, where marks stand; a few far off.
    const where = next();
    const x = where < 0.8 ? next() * 40 : where < 0.95 ? -6 + next() * 52 : -200 + next() * 400;
    const y = where < 0.8 ? next() * 24 : where < 0.95 ? (next() < 0.5 ? -4 + next() * 3.5 : 24.5 + next() * 3.5) : -200 + next() * 400;
    const w = 0.05 + next() * (where < 0.8 ? 1.5 : 0.6), h = 0.05 + next() * 0.6;
    boxes.push({ x0: x, y0: y, x1: x + w, y1: y + h });
  }
  return boxes;
}

const place = (obstacles: CrossRefBox[], clearOf?: CrossRefBox[]) =>
  elevationMarkDrafts({ measure: tableMeasure, planViewId: 'plan', layerId: '0', views, sheets, bounds, paperUnit: 0.1, factor: 1, obstacles, clearOf });
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

describe('elevation marks on a crowded plan', () => {
  it('stand where the search over every box put them', () => {
    const marks = place(crowd(6000));
    expect(marks.filter((d) => d.shape.type === 'text').map((d) => (d.shape as { text: string }).text).sort()).toEqual(['1 / A-201', '2 / A-201', '3 / A-201', '4 / A-201']);
    // Taken with the search that tested every box (before this change), on this scene.
    expect(hash(marks)).toBe('281fb76ad23606ea');
  });

  it('stand where the search over every box put them when the whole side is taken and they move out', () => {
    // Strips along every side push each mark one or more steps further out, where the bands are tested again.
    const strips: CrossRefBox[] = [
      { x0: -1e3, y0: -1.2, x1: 1e3, y1: -0.6 }, { x0: -1e3, y0: 24.6, x1: 1e3, y1: 25.2 },
      { x0: -1.2, y0: -1e3, x1: -0.6, y1: 1e3 }, { x0: 40.6, y0: -1e3, x1: 41.2, y1: 1e3 },
    ];
    expect(hash(place([...crowd(3000), ...strips], strips))).toBe('5d2a263e25b91baa');
  });

  it('keep clear of a box past the corner when the mark is wider than its side', () => {
    // A side 0.6 m long holds a mark about 1.4 m wide, so where the mark starts it reaches past both corners, onto boxes
    // beyond them that no place along the side could reach.
    const narrow = { min: { x: 0, y: 0 }, max: { x: 0.6, y: 10 } };
    const beyond: CrossRefBox[] = [-1, 1].flatMap((side) => [
      { x0: side < 0 ? -3 : 1.0, x1: side < 0 ? -0.4 : 4, y0: -1.2, y1: -0.1 },
      { x0: side < 0 ? -3 : 1.0, x1: side < 0 ? -0.4 : 4, y0: 10.1, y1: 11.2 },
    ]);
    const marks = elevationMarkDrafts({ measure: tableMeasure, planViewId: 'plan', layerId: '0', views, sheets, bounds: narrow, paperUnit: 0.1, factor: 1, obstacles: beyond });
    const labels = marks.filter((d) => d.shape.type === 'text' && /^(1|3) /.test((d.shape as { text: string }).text));
    expect(labels).toHaveLength(2);
    for (const label of labels) {
      const y = (label.shape as { p: { y: number } }).p.y;
      expect(y < -1.2 || y > 11.2, `${(label.shape as { text: string }).text} stands beyond the boxes, at y ${y}`).toBe(true);
    }
  });
});
