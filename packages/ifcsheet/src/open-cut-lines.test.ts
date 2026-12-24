/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A cut outline that does not close has no face, only its cut lines, marked `unfilled` (`open-outlines.ts` of
 * `@ifc-lite/drawing-2d`). An element can have such an outline beside faces of its own. The two steps that redraw an
 * element's cut lines from the outline of its faces leave those lines where they are: nothing else draws them.
 */

import type { Drawing2D, DrawingLine, DrawingPolygon } from '@ifc-lite/drawing-2d';
import { describe, expect, it } from 'vitest';
import { joinLikeCuts } from './cut-join-drawing.js';
import { atDetailLevel } from './detail-level.js';

const face = (entityId: number, x0: number, x1: number, materialId?: number): DrawingPolygon => ({
  polygon: { outer: [{ x: x0, y: 0 }, { x: x1, y: 0 }, { x: x1, y: 1 }, { x: x0, y: 1 }], holes: [] }, entityId, ifcType: 'IfcWall', modelIndex: 0, isCut: true, ...(materialId ? { materialId } : {}),
});
const cut = (entityId: number, x0: number, y0: number, x1: number, y1: number, unfilled?: true): DrawingLine => ({
  line: { start: { x: x0, y: y0 }, end: { x: x1, y: y1 } }, category: 'cut', visibility: 'visible', entityId, ifcType: 'IfcWall', modelIndex: 0, depth: 0, ...(unfilled ? { unfilled } : {}),
});

describe('the cut lines of an outline that does not close', () => {
  it('stay at the coarse detail level, where the line between two layers goes', () => {
    const open = cut(1, 5, 0, 7, 0, true);
    const drawing = { cutPolygons: [face(1, 0, 1, 7), face(1, 1, 2, 8)], lines: [cut(1, 0, 0, 2, 0), cut(1, 1, 0, 1, 1), open] } as unknown as Drawing2D;
    const { lines, cutPolygons } = atDetailLevel(drawing, 'coarse');
    expect(cutPolygons).toHaveLength(1);
    expect(lines).toEqual([drawing.lines[0], open]);
  });

  it('stay when the faces of two walls join, where the line between the two goes', () => {
    const open = cut(1, 5, 0, 7, 0, true);
    const drawing = { cutPolygons: [face(1, 0, 1), face(2, 1, 2)], lines: [cut(1, 1, 0, 1, 1), cut(2, 1, 0, 1, 1), open] };
    const { lines, cutPolygons } = joinLikeCuts(drawing, () => 'brick');
    expect(cutPolygons).toHaveLength(1);
    expect(lines).toEqual([open]);
  });
});
