/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): below an elevation's ground line every hidden line was drawn (#1059), so a basement printed as a band of
 * dashed windows, stairs and wall joints (HouseZ, C20, schependomlaan, skolebygg). By default a facade now draws the dashed outer
 * outline of what lies below its ground, one shape per connected part; the view can ask for all of it or for nothing.
 */

import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import { describe, expect, it } from 'vitest';
import { atBelowGround, belowGroundOutline, resolveBelowGround } from './below-ground.js';
import { drawingWithGround, isBelowGround } from './ground.js';
import { readGraphics } from './view-graphics-read.js';
import { resolveViewGraphics } from './view-templates.js';
import type { ProjectView } from './types.js';

type P = [number, number];
let id = 0;
const line = (a: P, b: P, ifcType = 'IfcWall'): DrawingLine => ({
  line: { start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] } },
  category: 'silhouette', visibility: 'visible', entityId: ++id, ifcType, modelIndex: 0, depth: 1,
});
const rect = (x0: number, y0: number, x1: number, y1: number, ifcType?: string): DrawingLine[] =>
  [line([x0, y0], [x1, y0], ifcType), line([x1, y0], [x1, y1], ifcType), line([x1, y1], [x0, y1], ifcType), line([x0, y1], [x0, y0], ifcType)];

/**
 * A facade 10 m wide standing on its ground at y = 0, with a basement 3 m deep under it: the basement wall's outline, a joint across
 * it, a basement window inside it, and a stair touching its floor. Above the ground a window, which stays as it is.
 */
function facade(): Drawing2D {
  const lines = [
    ...rect(0, -3, 10, 6),
    line([5, -3], [5, 0]),
    ...rect(2, -2, 3.5, -1, 'IfcWindow'),
    line([7, -3], [8, -2], 'IfcStair'), line([8, -2], [9, -3], 'IfcStair'),
    ...rect(2, 2, 3.5, 3.5, 'IfcWindow'),
  ];
  const drawing = { lines, cutPolygons: [], projectionPolygons: [], bounds: { min: { x: 0, y: -3 }, max: { x: 10, y: 6 } } } as unknown as Drawing2D;
  return drawingWithGround(drawing, 'elevation', { groundY: 0 });
}

/** The lines as rounded segments, each written low end first. */
const segments = (lines: readonly DrawingLine[]): string[] => lines.map(({ line: { start: a, end: b } }) => {
  const [p, q] = [a, b].sort((u, v) => u.x - v.x || u.y - v.y);
  return `${p.x.toFixed(2)},${p.y.toFixed(2)}-${q.x.toFixed(2)},${q.y.toFixed(2)}`;
}).sort();

describe('what a facade draws below its ground line (#557)', () => {
  it('by default, the dashed outer outline only: no window, joint or stair inside it, each edge one dashed line', () => {
    const drawing = atBelowGround(facade(), 'outline');
    const below = drawing.lines.filter(isBelowGround);
    expect(segments(below)).toEqual(['0.00,-3.00-0.00,0.00', '0.00,-3.00-10.00,-3.00', '10.00,-3.00-10.00,0.00']);
    expect(below.every((l) => l.visibility === 'hidden' && l.category === 'hidden')).toBe(true);
  });

  it('keeps what lies above the ground as it was', () => {
    const drawn = facade();
    const before = drawn.lines.filter((l) => !isBelowGround(l));
    expect(atBelowGround(drawn, 'outline').lines.filter((l) => !isBelowGround(l))).toEqual(before);
    expect(before.some((l) => l.ifcType === 'IfcWindow')).toBe(true);
  });

  it('draws every hidden line with `all`, and nothing below the ground with `none`', () => {
    const all = facade();
    expect(atBelowGround(all, 'all')).toBe(all);
    expect(all.lines.filter(isBelowGround).length).toBeGreaterThan(3);
    expect(atBelowGround(facade(), 'none').lines.filter(isBelowGround)).toEqual([]);
  });

  it('outlines two parts apart as two shapes', () => {
    const lines = [...rect(0, -2, 3, 1), ...rect(6, -1, 9, 1)];
    const drawing = drawingWithGround({ lines, cutPolygons: [], projectionPolygons: [], bounds: { min: { x: 0, y: -2 }, max: { x: 9, y: 1 } } } as unknown as Drawing2D, 'elevation', { groundY: 0 });
    expect(segments(belowGroundOutline(drawing.lines))).toEqual([
      '0.00,-2.00-0.00,0.00', '0.00,-2.00-3.00,-2.00', '3.00,-2.00-3.00,0.00',
      '6.00,-1.00-6.00,0.00', '6.00,-1.00-9.00,-1.00', '9.00,-1.00-9.00,0.00',
    ]);
  });
});

describe('the view setting', () => {
  it('is the outline unless the view or its template says otherwise, and a project file keeps only the three values', () => {
    expect(resolveBelowGround(undefined)).toBe('outline');
    expect(readGraphics({ belowGround: 'none' }, 'g').belowGround).toBe('none');
    expect(readGraphics({ belowGround: 'dashed' }, 'g').belowGround).toBeUndefined();
    const template = { id: 't', name: 'Facades', kind: 'elevation' as const, graphics: { belowGround: 'all' as const } };
    const view = { id: 'v', templateId: 't', graphics: {} } as unknown as ProjectView;
    expect(resolveBelowGround(resolveViewGraphics(view, [template]))).toBe('all');
    const own = { ...view, graphics: { belowGround: 'none' } } as unknown as ProjectView;
    expect(resolveBelowGround(resolveViewGraphics(own, [template]))).toBe('none');
  });
});
