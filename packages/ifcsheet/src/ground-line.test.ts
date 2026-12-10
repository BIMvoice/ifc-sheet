/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A facade elevation of a model without terrain stands on a ground line (every drafter draws one): one heavy line at the ground
 * storey, a little past the building on both sides. A section, and an elevation with terrain, are as they were.
 */

import { describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import { drawingWithGround, groundLevelY, GROUND_OVERHANG_M } from './ground.js';

const wall = (x0: number, y0: number, x1: number, y1: number): DrawingLine => ({
  line: { start: { x: x0, y: y0 }, end: { x: x1, y: y1 } }, category: 'projection', visibility: 'visible', entityId: 1, ifcType: 'IfcWall', modelIndex: 0, depth: 0,
});
const house = (): Drawing2D => ({
  lines: [wall(0, -3, 4, -3), wall(4, -3, 4, 3), wall(4, 3, 0, 3), wall(0, 3, 0, -3)], cutPolygons: [], projectionPolygons: [],
  bounds: { min: { x: 0, y: -3 }, max: { x: 4, y: 3 } },
} as unknown as Drawing2D);

describe('the ground line of an elevation without terrain', () => {
  it('is one heavy line at the given ground, past the building on both sides', () => {
    const out = drawingWithGround(house(), 'elevation', { groundY: 0 });
    const ground = out.lines.filter((l) => l.category === 'silhouette');
    expect(ground).toHaveLength(1);
    expect(ground[0].line.start).toEqual({ x: -GROUND_OVERHANG_M, y: 0 });
    expect(ground[0].line.end).toEqual({ x: 4 + GROUND_OVERHANG_M, y: 0 });
    // The basement below it is drawn, hidden (ground-below.test.ts): nothing of the building is cut away.
    expect(out.lines.filter((l) => l.visibility === 'hidden')).toHaveLength(3);
    expect(out.lines).toHaveLength(7);
    expect(out.bounds.min.x).toBeCloseTo(-GROUND_OVERHANG_M);
  });

  it('is at the lowest point of the building when no ground is known', () => {
    const [g] = drawingWithGround(house(), 'elevation').lines.filter((l) => l.category === 'silhouette');
    expect(g.line.start.y).toBe(-3);
  });

  it('is not drawn in a section', () => {
    const d = house();
    expect(drawingWithGround(d, 'section', { groundY: 0 })).toBe(d);
  });

  it('takes the storey nearest 0 as ground, a basement staying below it', () => {
    expect(groundLevelY([{ elevation: -2.8 }, { elevation: 0 }, { elevation: 2.8 }])).toBe(0);
    expect(groundLevelY([{ elevation: -2.8 }, { elevation: 0.15 }, { elevation: 3 }])).toBe(0.15);
    expect(groundLevelY([{ elevation: 100 }, { elevation: 103 }])).toBe(100);
    expect(groundLevelY([{ elevation: 0, floorY: -0.05 }])).toBe(-0.05);
    expect(groundLevelY([])).toBeNull();
  });
});
