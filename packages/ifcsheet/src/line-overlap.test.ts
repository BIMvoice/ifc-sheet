/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A segment several lines lie on is drawn once (the DXF of FZK held 787 extra copies of identical segments, 15% of its
 * segments, up to twenty on one roof edge). The grouping both the app's sheets and the headless sheets pen through.
 */

import { describe, expect, it } from 'vitest';
import { penGroups } from './drawing-pens.js';
import { hiddenLineEntry } from './element-graphics.js';
import { PEN_TABLE, viewStyler, type StyleItem } from './view-style.js';

type Ends = { start: { x: number; y: number }; end: { x: number; y: number } };
const seg = (x0: number, y0: number, x1: number, y1: number): Ends => ({ start: { x: x0, y: y0 }, end: { x: x1, y: y1 } });
const item = (entityId: number, category: string, line: Ends): StyleItem => ({ entityId, ifcType: 'IfcWall', category, line });
const s = viewStyler({ graphics: undefined });
const strokes = (lines: StyleItem[]) => penGroups([], lines, s).flatMap((g) => g.lines.map((l) => ({ layer: g.layer, width: g.width, line: l.line! })));

describe('a segment several lines lie on is drawn once', () => {
  it('draws a seen line lying on a cut line once, in the cut pen on the cut layer', () => {
    const out = strokes([item(1, 'projection', seg(0, 0, 4, 0)), item(1, 'cut', seg(4, 0, 0, 0))]);
    expect(out).toHaveLength(1);
    expect(out[0].layer).toBe('CUT');
    expect(out[0].width).toBe(PEN_TABLE.pens.cut);
  });

  it('collapses twenty identical seen lines of different elements into one', () => {
    const out = strokes(Array.from({ length: 20 }, (_, i) => item(i + 1, 'projection', seg(0, 2, 5, 2))));
    expect(out).toHaveLength(1);
    expect(out[0].layer).toBe('SEEN');
  });

  it('drops a hidden line under a seen line', () => {
    expect(strokes([item(1, 'hidden', seg(1, 1, 1, 3)), item(2, 'projection', seg(1, 3, 1, 1))]).map((o) => o.layer)).toEqual(['SEEN']);
  });

  it('keeps what sticks out of a line partly covered, in its own direction', () => {
    const out = strokes([item(1, 'cut', seg(0, 0, 0, 3)), item(2, 'projection', seg(0, -1, 0, 2))]);
    const seen = out.filter((o) => o.layer === 'SEEN');
    expect(seen).toHaveLength(1);
    expect(seen[0].line.start.y).toBeCloseTo(-1, 9);
    expect(seen[0].line.end.y).toBeCloseTo(0, 9);
    expect(seen[0].line.start.x).toBeCloseTo(0, 9);
  });

  it('leaves lines that only touch, run parallel close by, or cross alone', () => {
    const lines = [item(1, 'cut', seg(0, 0, 2, 0)), item(2, 'projection', seg(2, 0, 4, 0)), item(3, 'projection', seg(0, 0.005, 2, 0.005)), item(4, 'projection', seg(1, -1, 1, 1))];
    expect(strokes(lines)).toHaveLength(4);
  });

  it('keeps a line restyled on its own (#189) over the cut line it lies on: its pen is what the person chose', () => {
    const WALL = '2O2Fr$t4X7Zf8NOew3FLOH';
    const seen = item(1, 'projection', seg(0, 0, 4, 0));
    // The cut line is another element's (a slab edge under the wall's seen line): the override is the seen line's alone.
    const styled = viewStyler({ graphics: { lineStyles: { [hiddenLineEntry(WALL, seen.line!)]: { color: '#ff0000' } } }, globalIdOf: (id) => (id === 1 ? WALL : 'other') });
    const groups = penGroups([], [seen, item(2, 'cut', seg(0, 0, 4, 0))], styled);
    expect(groups.map((g) => [g.layer, g.stroke, g.lines.length])).toEqual([['SEEN', '#ff0000', 1]]);
  });
});
