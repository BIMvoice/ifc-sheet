/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A facade elevation of a model without terrain stops at its ground line: what lies below it (a footing, a basement wall, a tank)
 * is drawn hidden, dashed in the hidden pen, and a line that crosses the ground line is split there, solid above and dashed below.
 * The view's "no hidden lines" leaves those parts in (`leftOutWithoutHidden`). Found on the South elevation of model A (A-201), the
 * tank of model B and the basement of model C in the 2026-12-10 acceptance review. A section is not changed: it shows a basement cut.
 */

import { describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine, DrawingPolygon } from '@ifc-lite/drawing-2d';
import { drawingWithGround, isBelowGround, leftOutWithoutHidden } from './ground.js';

const TOL = 1e-6;
const line = (x0: number, y0: number, x1: number, y1: number, extra: Partial<DrawingLine> = {}): DrawingLine => ({
  line: { start: { x: x0, y: y0 }, end: { x: x1, y: y1 } }, category: 'projection', visibility: 'visible', entityId: 1, ifcType: 'IfcWall', modelIndex: 0, depth: 0, ...extra,
});
const square = (x0: number, y0: number, x1: number, y1: number): DrawingPolygon => ({
  polygon: { outer: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], holes: [] }, entityId: 1, ifcType: 'IfcWall', modelIndex: 0, isCut: false,
} as unknown as DrawingPolygon);

/** A box 4 m wide standing on the ground storey at y = 0 and reaching 1 m below it, a footing wholly below, one line found hidden. */
function box(): Drawing2D {
  const lines = [
    line(0, -1, 4, -1), line(4, -1, 4, 3), line(4, 3, 0, 3), line(0, 3, 0, -1), // the box, its sides crossing the ground
    line(-0.3, -1.4, 4.3, -1.4, { entityId: 2, ifcType: 'IfcFooting' }), // a footing, all below
    line(1, -0.5, 3, -0.5, { visibility: 'hidden' }), // found hidden by the generator
  ];
  return { lines, cutPolygons: [], projectionPolygons: [square(0, -1, 4, 3)], bounds: { min: { x: -0.3, y: -1.4 }, max: { x: 4.3, y: 3 } } } as unknown as Drawing2D;
}

const seen = (l: DrawingLine) => l.visibility !== 'hidden' && l.category !== 'hidden';
const lowest = (l: DrawingLine) => Math.min(l.line.start.y, l.line.end.y);
const length = (ls: DrawingLine[]) => ls.reduce((s, l) => s + Math.hypot(l.line.end.x - l.line.start.x, l.line.end.y - l.line.start.y), 0);

describe('a facade elevation stops at its ground line', () => {
  const out = drawingWithGround(box(), 'elevation', { groundY: 0 });

  it('draws no seen line below the ground line', () => {
    expect(out.lines.filter((l) => seen(l) && lowest(l) < -TOL)).toEqual([]);
  });

  it('draws what is below hidden, in the hidden pen, and keeps it when the view leaves hidden lines out', () => {
    const below = out.lines.filter(isBelowGround);
    // The box's bottom (4 m), its two sides from the ground down (1 m each) and the footing (4.6 m).
    expect(length(below)).toBeCloseTo(4 + 1 + 1 + 4.6, 6);
    for (const l of below) {
      expect(l.category).toBe('hidden');
      expect(l.visibility).toBe('hidden');
      expect(Math.max(l.line.start.y, l.line.end.y)).toBeLessThanOrEqual(TOL);
      expect(leftOutWithoutHidden(l)).toBe(false);
    }
  });

  it('splits a line that crosses the ground line there: solid above, dashed below', () => {
    const side = out.lines.filter((l) => l.line.start.x === 4 && l.line.end.x === 4);
    expect(side).toHaveLength(2);
    const [above, under] = seen(side[0]) ? side : [side[1], side[0]];
    expect(seen(above)).toBe(true);
    expect([above.line.start.y, above.line.end.y].sort((a, b) => a - b)).toEqual([0, 3]);
    expect(isBelowGround(under)).toBe(true);
    expect([under.line.start.y, under.line.end.y].sort((a, b) => a - b)).toEqual([-1, 0]);
  });

  it('turns every part below the line one way, so two edges drawn on one another dash in step (the South elevation of a sample model)', () => {
    // The box's sides were drawn one up (x = 4) and one down (x = 0): below the ground both run down from it, the bottom left to right.
    for (const l of out.lines.filter(isBelowGround)) {
      const { start: a, end: b } = l.line;
      expect(a.y > b.y + TOL || (Math.abs(a.y - b.y) <= TOL && a.x <= b.x)).toBe(true);
    }
  });

  it('leaves a line found hidden as it was: a view without hidden lines still leaves it out', () => {
    const hidden = out.lines.filter((l) => l.line.start.y === -0.5);
    expect(hidden).toHaveLength(1);
    expect(isBelowGround(hidden[0])).toBe(false);
    expect(leftOutWithoutHidden(hidden[0])).toBe(true);
  });

  it('stops the fills at the ground line and keeps the frame', () => {
    expect(Math.min(...out.projectionPolygons.flatMap((p) => p.polygon.outer.map((q) => q.y)))).toBeCloseTo(0, 9);
    expect(out.bounds.min.y).toBeCloseTo(-1.4, 9);
  });

  it('changes nothing without a known ground, and nothing in a section', () => {
    expect(drawingWithGround(box(), 'elevation').lines.some(isBelowGround)).toBe(false);
    const d = box();
    expect(drawingWithGround(d, 'section', { groundY: 0 })).toBe(d);
  });
});
