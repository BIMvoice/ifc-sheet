/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A louvred window (hundreds of slat edges in one square metre, as in the Rhino export HouseZ, ISSUE_034) printed as a solid black
 * rectangle on an elevation; a plain window printed as an outline. The coarse level draws the packed one by its outline.
 */

import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import { describe, expect, it } from 'vitest';
import { withLegibleJoinery } from './dense-joinery.js';
import { atDetailLevel } from './detail-level.js';

const line = (entityId: number, ifcType: string, x0: number, y0: number, x1: number, y1: number, extra: Partial<DrawingLine> = {}): DrawingLine => ({
  line: { start: { x: x0, y: y0 }, end: { x: x1, y: y1 } }, category: 'projection', visibility: 'visible', entityId, ifcType, modelIndex: 0, depth: 2, ...extra,
});

/** A square metre of slats: `rows` horizontal edges across it, each with a short rounded-edge diagonal. */
const slats = (entityId: number, ifcType: string, rows: number): DrawingLine[] =>
  Array.from({ length: rows }, (_, i) => [line(entityId, ifcType, 0, i / rows, 1, i / rows), line(entityId, ifcType, 0, i / rows, 0.006, i / rows + 0.006)]).flat();

/** A plain window: its frame and a mullion. */
const plain = (entityId: number): DrawingLine[] => [
  line(entityId, 'IfcWindow', 0, 0, 1, 0), line(entityId, 'IfcWindow', 1, 0, 1, 1), line(entityId, 'IfcWindow', 1, 1, 0, 1), line(entityId, 'IfcWindow', 0, 1, 0, 0), line(entityId, 'IfcWindow', 0.5, 0, 0.5, 1),
];

const of = (lines: DrawingLine[]) => ({ lines, cutPolygons: [], projectionPolygons: [] } as unknown as Drawing2D);
const ids = (d: Drawing2D, id: number) => d.lines.filter((l) => l.entityId === id);

describe('a window too fine to print is drawn by its outline (ISSUE_034 HouseZ)', () => {
  it('replaces the 600 lines of a louvred window by the rectangle that bounds them', () => {
    const out = withLegibleJoinery(of(slats(1, 'IfcWindow', 300)));
    const mine = ids(out, 1);
    expect(mine).toHaveLength(4);
    const xs = mine.flatMap((l) => [l.line.start.x, l.line.end.x]);
    const ys = mine.flatMap((l) => [l.line.start.y, l.line.end.y]);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys)]).toEqual([0, 1, 0]);
    expect(mine.every((l) => l.category === 'projection' && l.visibility === 'visible' && l.depth === 2)).toBe(true);
  });

  it('leaves a plain window, a door of few lines, and a wall with as many lines as the slats, as they were', () => {
    const input = of([...plain(2), ...slats(3, 'IfcWall', 300), ...slats(4, 'IfcDoor', 10)]);
    expect(withLegibleJoinery(input)).toBe(input);
  });

  it('keeps the hidden and cut lines of the window, and the lines of the others', () => {
    const hidden = line(1, 'IfcWindow', 0, 0, 1, 1, { visibility: 'hidden' });
    const cut = line(1, 'IfcWindow', 0, 0, 0, 1, { category: 'cut' });
    const out = withLegibleJoinery(of([hidden, ...slats(1, 'IfcWindow', 300), cut, ...plain(2)]));
    expect(ids(out, 1)).toHaveLength(4 + 2);
    expect(ids(out, 1)).toContain(hidden);
    expect(ids(out, 1)).toContain(cut);
    expect(ids(out, 2)).toHaveLength(5);
  });

  it('is the coarse level that does it: 1:100 and smaller; 1:50 and larger keep every slat', () => {
    const input = of(slats(1, 'IfcWindow', 300));
    expect(ids(atDetailLevel(input, 'coarse'), 1)).toHaveLength(4);
    expect(atDetailLevel(input, 'fine')).toBe(input);
    expect(atDetailLevel(input, 'medium')).toBe(input);
  });
});
