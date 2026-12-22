/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The cover lines a sheet's door and window symbols give way to are merged once per drawing and styler, then shared: every
 * sheet that shows a view (the Wall's, the issue's) merged them again, 25 s of the issue of a large model (28 sheets), 2026-12-18. The shared value
 * is the same lines `coverLinesOf` gives, and a new styler (the view's graphics or standard changed) merges them anew. `appViewStyler` gives one styler for the same
 * inputs, which is why sheets of the same view share them.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { coverLinesOf } from '@bimvoice/ifcsheet';
import { DEFAULT_GRAPHIC_STANDARD } from '@/drafting/graphic-standard';
import { appViewStyler } from '@/project/view-styler';
import { sharedCoverLines } from './sheet-memos';

const seg = (x0: number, y0: number, x1: number, y1: number, category: string) =>
  ({ line: { start: { x: x0, y: y0 }, end: { x: x1, y: y1 } }, category, visibility: 'visible', entityId: 7, ifcType: 'IfcWall', modelIndex: 0, depth: 0 });
// Two cut lines on one line overlapping by a metre, and a seen line apart.
const drawing = {
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 10, includeHiddenLines: true, creaseAngle: 30, scale: 100 },
  lines: [seg(0, 0, 3, 0, 'cut'), seg(2, 0, 5, 0, 'cut'), seg(0, 2, 4, 2, 'projection')],
  cutPolygons: [], projectionPolygons: [],
  bounds: { min: { x: 0, y: 0 }, max: { x: 5, y: 2 } },
} as unknown as Drawing2D;

describe('the shared cover lines', () => {
  it('are the lines coverLinesOf gives, each segment once', () => {
    const styler = appViewStyler(undefined, drawing, DEFAULT_GRAPHIC_STANDARD);
    assert.deepEqual(sharedCoverLines(drawing, styler), coverLinesOf(drawing.lines, styler));
  });

  it('are merged once for a drawing and styler, and again for a new styler', () => {
    const styler = appViewStyler(undefined, drawing, DEFAULT_GRAPHIC_STANDARD);
    const first = sharedCoverLines(drawing, styler);
    assert.equal(sharedCoverLines(drawing, styler), first, 'a second sheet showing the view reuses them');
    const restyled = appViewStyler(undefined, drawing, { ...DEFAULT_GRAPHIC_STANDARD });
    assert.notEqual(restyled, styler);
    assert.notEqual(sharedCoverLines(drawing, restyled), first, 'a new styler merges them anew');
  });
});
