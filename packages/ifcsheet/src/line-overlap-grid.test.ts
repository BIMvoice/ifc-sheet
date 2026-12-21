/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The merge of lines on one line finds a line's neighbours through a grid of cells, now a column per x index and a cell per y
 * index in it, each cell taken once per search by a stamp rather than through a set of keys (a large model's searches visited
 * millions of cells, and every key was garbage). The cases the grid's walk must still find: copies either side of a cell's
 * edge at negative coordinates, lines far beyond where the old numeric key reached (8,000 km), a line crossing many cells
 * whose copies sit in different ones, and a merge run twice giving the same answer (a stale stamp would skip a cell).
 */

import { describe, expect, it } from 'vitest';
import { penGroups } from './drawing-pens.js';
import { viewStyler, type StyleItem } from './view-style.js';

type P = { x: number; y: number };
const item = (entityId: number, category: string, start: P, end: P): StyleItem => ({ entityId, ifcType: 'IfcWall', category, line: { start, end } });
const s = viewStyler({ graphics: undefined });
// A new array each time: the merge is kept per array, and a test that met the kept answer would test nothing.
const strokes = (lines: readonly StyleItem[]) => penGroups([], [...lines], s).flatMap((g) => g.lines.map((l) => ({ layer: g.layer, entityId: l.entityId, line: l.line! })));

describe('the grid of the line merge finds what lies on a line wherever it is', () => {
  it('merges a copy across a cell edge below zero (x = -7.5e-9 against x = 0, y below zero)', () => {
    const out = strokes([item(1, 'cut', { x: 0, y: -3 }, { x: 0, y: -0.1 }), item(2, 'projection', { x: -7.5e-9, y: -0.1 }, { x: -7.5e-9, y: -3 })]);
    expect(out.map((o) => o.layer)).toEqual(['CUT']);
  });

  it('merges copies and keeps what sticks out 10,000 km from the origin, beyond the old numeric key', () => {
    const X = 1e7;
    const out = strokes([
      item(1, 'cut', { x: X, y: 0 }, { x: X, y: 3 }),
      item(2, 'projection', { x: X, y: 3 }, { x: X, y: 0 }),
      item(3, 'projection', { x: X, y: -1 }, { x: X, y: 2 }),
      item(4, 'projection', { x: -X, y: -X }, { x: -X + 2, y: -X }),
      item(5, 'hidden', { x: -X + 2, y: -X }, { x: -X, y: -X }),
    ]);
    expect(out.map((o) => [o.layer, o.entityId])).toEqual([['CUT', 1], ['SEEN', 3], ['SEEN', 4]]);
    expect(out[1].line).toEqual({ start: { x: X, y: -1 }, end: { x: X, y: 0 } });
  });

  it('merges short copies along a long diagonal, each in its own cells, and keeps the pieces off its ends', () => {
    const long = item(1, 'cut', { x: -20, y: -20 }, { x: 30, y: 30 });
    const copies = Array.from({ length: 40 }, (_, i) => item(i + 2, 'projection', { x: -19 + i, y: -19 + i }, { x: -18.5 + i, y: -18.5 + i }));
    const before = item(50, 'projection', { x: -22, y: -22 }, { x: -19, y: -19 });
    const after = item(51, 'hidden', { x: 29, y: 29 }, { x: 31, y: 31 });
    const out = strokes([long, ...copies, before, after]);
    expect(out.map((o) => [o.layer, o.entityId])).toEqual([['CUT', 1], ['SEEN', 50], ['HIDDEN', 51]]);
    expect(out[1].line.start).toEqual({ x: -22, y: -22 });
    expect(out[1].line.end.x).toBeCloseTo(-20, 9);
    expect(out[2].line.start.x).toBeCloseTo(30, 9);
    expect(out[2].line.end.x).toBeCloseTo(31, 9);
  });

  it('gives the same lines when the same drawing is merged again', () => {
    const lines = Array.from({ length: 60 }, (_, i) => {
      const a = (i * 0.37) % Math.PI, r = 1 + (i % 7);
      const c = { x: (i % 5) * 0.25 - 0.5, y: Math.floor(i / 5) * 0.125 - 0.75 };
      return item(i + 1, ['cut', 'projection', 'hidden'][i % 3], c, { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
    });
    // Each line drawn again by another element, so every search meets cells it has met before.
    const twice = [...lines, ...lines.map((l) => ({ ...l, entityId: (l.entityId ?? 0) + 100 }))];
    const first = strokes(twice);
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((o) => (o.entityId ?? 0) <= 60)).toBe(true);
    expect(strokes(twice)).toEqual(first);
  });
});
