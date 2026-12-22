/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The merge of lines on one line (#1111) finds them through a grid that lists each cell's lines by direction, so that a line meets
 * only the lines that can lie on it: that took the merge of a large model (28 sheets) from about 34 s to 18 s. The cases a direction index could
 * miss: two copies on either side of a direction bin's edge, either side of the half turn where directions wrap, and a curve's
 * facet short enough to point anywhere while it lies on a long line. Each must still be drawn once.
 */

import { describe, expect, it } from 'vitest';
import { penGroups } from './drawing-pens.js';
import { viewStyler, type StyleItem } from './view-style.js';

type P = { x: number; y: number };
const item = (entityId: number, category: string, start: P, end: P): StyleItem => ({ entityId, ifcType: 'IfcWall', category, line: { start, end } });
const s = viewStyler({ graphics: undefined });
const strokes = (lines: StyleItem[]) => penGroups([], lines, s).flatMap((g) => g.lines.map((l) => ({ layer: g.layer, line: l.line! })));
const along = (angle: number, from: number, to: number, off = 0): [P, P] => {
  const u = { x: Math.cos(angle), y: Math.sin(angle) };
  const n = { x: -u.y, y: u.x };
  return [{ x: u.x * from + n.x * off, y: u.y * from + n.y * off }, { x: u.x * to + n.x * off, y: u.y * to + n.y * off }];
};

describe('lines on one line are merged whatever their direction', () => {
  it('merges a 3 cm piece on a long line when the two fall either side of a direction bin\'s edge', () => {
    const edge = Math.PI / 16;
    // The long line just under the edge, the piece 0.02 rad over it: its far end 0.6 mm off the long line, within 1 mm.
    const long = item(1, 'cut', ...along(edge - 0.001, 0, 4));
    const [a] = along(edge - 0.001, 1, 1);
    const tilt = edge + 0.019;
    const piece = item(2, 'projection', a, { x: a.x + Math.cos(tilt) * 0.03, y: a.y + Math.sin(tilt) * 0.03 });
    expect(strokes([long, piece]).map((o) => o.layer)).toEqual(['CUT']);
  });

  it('merges copies either side of the half turn, where directions wrap', () => {
    // The long line points 0.0002 rad short of half a turn (the last bin), the copy 0.0001 rad past none (the first): 0.0003 rad
    // apart, the copy's far end 0.6 mm off the long line.
    const long = item(1, 'cut', { x: 0, y: 0 }, { x: -3 * Math.cos(0.0002), y: 3 * Math.sin(0.0002) });
    const start = { x: -2.5 * Math.cos(0.0002), y: 2.5 * Math.sin(0.0002) };
    const copy = item(2, 'projection', start, { x: start.x + 2 * Math.cos(0.0001), y: start.y + 2 * Math.sin(0.0001) });
    expect(strokes([long, copy]).map((o) => o.layer)).toEqual(['CUT']);
  });

  it('merges a 5 mm facet lying on a long line two direction bins away from it', () => {
    const long = item(1, 'cut', { x: 0, y: 0 }, { x: 5, y: 0 });
    // A facet 5 mm long whose ends lie 0.97 mm either side of the long line: it points 0.39 rad off it, two bins over.
    const facet = item(2, 'projection', { x: 2, y: -0.00097 }, { x: 2 + 0.00460, y: 0.00097 });
    expect(strokes([long, facet]).map((o) => o.layer)).toEqual(['CUT']);
  });

  it('keeps a parallel line 5 mm off', () => {
    const out = strokes([item(1, 'cut', ...along(0.3, 0, 4)), item(2, 'projection', ...along(0.3, 0, 4, 0.005))]);
    expect(out.map((o) => o.layer).sort()).toEqual(['CUT', 'SEEN']);
  });
});
