/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Two drawings that differ are told apart at once and in a sentence (#1133). `assert.deepEqual` on FZK-Haus's views cut
 * from its elements in reverse did not fail: writing its message, Node's diff of the two printed drawings ran for over a
 * quarter of an hour. The drawing here has more lines than any FZK view, in reverse.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSectionConfig, type Drawing2D, type DrawingLine } from '@ifc-lite/drawing-2d';
import { assertSameDrawing, drawingDifference } from './same-drawing';

const LINES = 3000;

const line = (i: number): DrawingLine => ({
  line: { start: { x: i, y: 0 }, end: { x: i + 0.5, y: 2.5 } },
  category: 'projection', visibility: 'visible', entityId: 1000 + (i % 40), ifcType: 'IfcWall', modelIndex: 0, depth: i / 7,
});

function drawing(lines: DrawingLine[]): Drawing2D {
  return {
    config: createSectionConfig('z', 1),
    lines,
    cutPolygons: [{ polygon: { outer: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], holes: [] }, entityId: 7, ifcType: 'IfcSlab', modelIndex: 0, isCut: true }],
    projectionPolygons: [],
    bounds: { min: { x: 0, y: 0 }, max: { x: LINES, y: 2.5 } },
    stats: { cutLineCount: 0, projectionLineCount: lines.length, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 12, processingTimeMs: 0 },
  };
}

const inOrder = (): DrawingLine[] => Array.from({ length: LINES }, (_, i) => line(i));

/** The message `assertSameDrawing` fails with. */
function failure(actual: Drawing2D | null, expected: Drawing2D | null): string {
  try {
    assertSameDrawing(actual, expected, 'the south view');
  } catch (error) {
    if (error instanceof assert.AssertionError) return error.message;
    throw error;
  }
  return '';
}

describe('telling two drawings apart', () => {
  it('passes two drawings made alike', () => {
    assert.equal(drawingDifference(drawing(inOrder()), drawing(inOrder())), null);
    assertSameDrawing(drawing(inOrder()), drawing(inOrder()));
    assertSameDrawing(null, null);
  });

  it('says in a sentence that the same lines came in another order, however many they are', () => {
    const started = performance.now();
    const message = failure(drawing(inOrder().reverse()), drawing(inOrder()));
    const took = performance.now() - started;
    assert.match(message, /^the south view differs\. lines: 3000 of 3000 differ, the first at 0 /);
    assert.match(message, /the same items in another order$/);
    assert.ok(message.length < 1000, `the message is ${message.length} characters`);
    // Item by item this is milliseconds; the diff of the two printed drawings did not end.
    assert.ok(took < 20_000, `telling them apart took ${Math.round(took)} ms`);
  });

  it('names the first line that differs when the lines are not the same', () => {
    const moved = inOrder();
    moved[1234] = { ...moved[1234], line: { start: { x: 1234, y: 0 }, end: { x: 1234.5, y: 2.6 } } };
    const message = failure(drawing(moved), drawing(inOrder()));
    assert.match(message, /lines: 1 of 3000 differ, the first at 1234 /);
    assert.match(message, /"y":2\.6/);
    assert.doesNotMatch(message, /another order/);
  });

  it('tells a line with no end depth from one with it, and -0 from 0', () => {
    const sloped = inOrder();
    sloped[5] = { ...sloped[5], depthEnd: sloped[5].depth };
    assert.match(failure(drawing(sloped), drawing(inOrder())), /lines: 1 of 3000 differ, the first at 5 /);
    const signed = inOrder();
    signed[0] = { ...signed[0], depth: -0 };
    assert.match(failure(drawing(signed), drawing(inOrder())), /lines: 1 of 3000 differ, the first at 0 /);
  });

  it('says which list is longer, which is missing, and what else differs', () => {
    assert.match(failure(drawing(inOrder().slice(1)), drawing(inOrder())), /lines: 2999 items against 3000$/);
    assert.match(failure({ ...drawing(inOrder()), layerBaseCutPolygons: [] }, drawing(inOrder())), /layerBaseCutPolygons: 0 items against absent$/);
    const wider = drawing(inOrder());
    wider.bounds.max.x = LINES + 1;
    assert.match(failure(wider, drawing(inOrder())), /bounds: .*3001.* against .*3000/);
    assert.match(failure(null, drawing(inOrder())), /no drawing against a drawing$/);
  });
});
