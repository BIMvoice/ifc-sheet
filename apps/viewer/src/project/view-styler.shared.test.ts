/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet draws a view through a copy of its drawing with other bounds (`{ ...drawing, bounds }`, made again whenever the
 * viewport is fitted or placed again), and the view's styler was held on that copy: each copy had a styler of its own, and
 * the merge of the view's lines, kept per lines and styler, was done again for each. On a large model's 28-sheet set the merge
 * was 4 s of drawing the sheets. The styler is now held on the drawing's lines, which every copy shares: the same styler for
 * the same inputs and lines, a new one when an input or the lines change. The pens drawn are the ones drawn before.
 */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { viewportPens } from '@/components/viewer/sheets/viewport-pens';
import { DEFAULT_GRAPHIC_STANDARD } from '@/drafting/graphic-standard';
import { appViewStyler } from './view-styler';
import type { ResolvedViewGraphics } from './types';

const MM = { scale: 1000, x: 0, y: 0 };
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** A plan's worth of lines: walls' cut and seen lines on a 25 cm module, many drawn twice or in part, and a few cut faces. */
function plan(count: number, seed: number): Drawing2D {
  const next = sequence(seed);
  const lines: unknown[] = [];
  while (lines.length < count) {
    const across = next() < 0.5, at = Math.floor(next() * 120) * 0.25, from = next() * 20, to = from + 0.3 + next() * 8;
    const kind = ['cut', 'projection', 'hidden'][Math.floor(next() * 3)];
    const seg = (a: number, b: number) => ({
      line: across ? { start: { x: at, y: a }, end: { x: at, y: b } } : { start: { x: a, y: at }, end: { x: b, y: at } },
      category: kind, visibility: kind === 'hidden' ? 'hidden' : 'visible', entityId: 1 + Math.floor(next() * 300), ifcType: next() < 0.6 ? 'IfcWall' : 'IfcSlab', modelIndex: 0, depth: 0,
    });
    lines.push(seg(from, to));
    if (next() < 0.5) lines.push(seg(to - next() * (to - from), from + next() * (to - from)));
  }
  const cutPolygons = Array.from({ length: 40 }, (_, i) => {
    const x = (i % 8) * 3, y = Math.floor(i / 8) * 3;
    return { polygon: { outer: [{ x, y }, { x: x + 2, y }, { x: x + 2, y: y + 0.25 }, { x, y: y + 0.25 }], holes: [] }, entityId: 1 + i, ifcType: 'IfcWall', modelIndex: 0, isCut: true };
  });
  return {
    config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 10, includeHiddenLines: true, creaseAngle: 30, scale: 100 },
    lines, cutPolygons, projectionPolygons: [], bounds: { min: { x: 0, y: 0 }, max: { x: 30, y: 30 } },
  } as unknown as Drawing2D;
}

const refitted = (drawing: Drawing2D): Drawing2D => ({ ...drawing, bounds: { min: { x: -5, y: -5 }, max: { x: 40, y: 40 } } });

describe('the styler of a view\'s drawing', () => {
  it('is the same one for the drawing and for a copy of it fitted to other bounds', () => {
    const drawing = plan(50, 3);
    const styler = appViewStyler(undefined, drawing, DEFAULT_GRAPHIC_STANDARD);
    assert.equal(appViewStyler(undefined, drawing, DEFAULT_GRAPHIC_STANDARD), styler, 'asked again');
    assert.equal(appViewStyler(undefined, refitted(drawing), DEFAULT_GRAPHIC_STANDARD), styler, 'for a refitted copy');
    assert.equal(appViewStyler(undefined, refitted(refitted(drawing)), DEFAULT_GRAPHIC_STANDARD), styler, 'for a copy of a copy');
  });

  it('is a new one when the standard, the graphics or the lines change', () => {
    const drawing = plan(50, 5);
    const styler = appViewStyler(undefined, drawing, DEFAULT_GRAPHIC_STANDARD);
    assert.notEqual(appViewStyler(undefined, drawing, { ...DEFAULT_GRAPHIC_STANDARD }), styler, 'another standard');
    const graphics: ResolvedViewGraphics = { categories: { walls: { visible: false } } };
    const hiding = appViewStyler(graphics, drawing, DEFAULT_GRAPHIC_STANDARD);
    assert.notEqual(hiding, styler, 'other graphics');
    assert.equal(hiding.inputs.graphics, graphics, 'made from them');
    assert.equal(appViewStyler(undefined, drawing, DEFAULT_GRAPHIC_STANDARD), styler, 'and the first is still the one for its own inputs');
    assert.notEqual(appViewStyler(undefined, { ...drawing, lines: [...drawing.lines] }, DEFAULT_GRAPHIC_STANDARD), styler, 'the same lines in a new list: another drawing');
    assert.notEqual(appViewStyler(undefined, plan(50, 5), DEFAULT_GRAPHIC_STANDARD), styler, 'another drawing');
  });

  it('is held for a drawing with no lines as it was: on the drawing itself', () => {
    const bare = {};
    const styler = appViewStyler(undefined, bare, DEFAULT_GRAPHIC_STANDARD);
    assert.equal(appViewStyler(undefined, bare, DEFAULT_GRAPHIC_STANDARD), styler);
    assert.notEqual(appViewStyler(undefined, {}, DEFAULT_GRAPHIC_STANDARD), styler);
    assert.equal(appViewStyler(undefined, null, DEFAULT_GRAPHIC_STANDARD), appViewStyler(undefined, null, DEFAULT_GRAPHIC_STANDARD));
  });
});

describe('the pens of a drawing and of its refitted copy', () => {
  it('are the same pens, the ones drawn before', () => {
    const drawing = plan(6000, 7);
    const pens = viewportPens(drawing, undefined, MM, 'down', []);
    assert.ok(pens.length >= 2, 'cut lines and seen lines at least');
    assert.deepEqual(viewportPens(refitted(drawing), undefined, MM, 'down', []), pens);
    // Taken with the code before this change (a styler per drawing object, the merge by registration order), on this drawing.
    assert.equal(hash(pens), 'e42e8d024e765c97');
  });
});
