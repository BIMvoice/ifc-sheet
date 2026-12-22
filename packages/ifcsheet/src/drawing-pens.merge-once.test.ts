/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A drawing's lines are merged once per styler, and the pens, the lines drawn once and the cover lines are made from that one
 * merge: on the heavy elevations of a large model (28 sheets) the merge took over a second and a sheet asked for it twice (2026-12-18).
 */
import { describe, expect, it } from 'vitest';
import { coverLinesOf, linesDrawnOnce, penGroups } from './drawing-pens.js';
import { withoutOverlaps } from './line-overlap.js';
import { viewStyler, type StyleItem, type ViewStyler } from './view-style.js';

type Ends = NonNullable<StyleItem['line']>;
const item = (entityId: number, category: string, line: Ends): StyleItem => ({ entityId, ifcType: 'IfcWall', category, line });
const ends = (x1: number, y1: number, x2: number, y2: number): Ends => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 } });

/** The styler, with a count of the lines it was asked to style: one merge styles every line once. */
function counted(): { styler: ViewStyler; asked: () => number } {
  const base = viewStyler({ graphics: undefined });
  let n = 0;
  return { styler: { ...base, line: (l) => { n++; return base.line(l); } }, asked: () => n };
}

const lines: StyleItem[] = [
  item(1, 'cut', ends(0, 0, 10, 0)),
  item(2, 'projection', ends(2, 0, 6, 0)), // on the cut line: merged away
  item(3, 'projection', ends(0, 5, 10, 5)),
  item(4, 'hidden', ends(0, 8, 4, 8)),
];

describe('a drawing\'s lines merged once', () => {
  it('styles each line once for the pens, the lines drawn once and the cover lines together', () => {
    const { styler, asked } = counted();
    const pens = penGroups([], lines, styler);
    const once = linesDrawnOnce(lines, styler);
    const cover = coverLinesOf(lines, styler);
    expect(asked()).toBe(lines.length);
    // The same answers as a merge of their own.
    const fresh = withoutOverlaps(lines.map((l) => ({ item: l, style: styler.line(l) })));
    expect(once).toEqual(fresh.map((l) => l.item));
    expect(pens.flatMap((g) => g.lines)).toEqual(fresh.filter((l) => l.style.visible).map((l) => l.item));
    expect(cover.length).toBe(2);
  });

  it('merges again for another styler, another array of the same lines, or lines that are not an array', () => {
    const { styler, asked } = counted();
    coverLinesOf(lines, styler);
    const other = counted();
    coverLinesOf(lines, other.styler);
    expect(other.asked()).toBe(lines.length);
    coverLinesOf([...lines], styler);
    coverLinesOf(new Set(lines), styler);
    coverLinesOf(new Set(lines), styler);
    expect(asked()).toBe(lines.length * 4);
  });
});
