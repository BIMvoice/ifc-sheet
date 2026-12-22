/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Test-only: whether two drawings are the same, said in one short sentence when they are not.
 *
 * `assert.deepEqual` on two whole drawings is right while they are equal and a trap when they are not. To write its
 * message Node prints both values one property a line and diffs the two texts (`internal/assert/myers_diff`), and that
 * diff keeps a copy of an array as long as both texts together for every line that differs. A drawing of a few hundred
 * lines prints to several thousand lines of text, so two drawings holding the same lines in another order asked for
 * gigabytes: the test neither passed nor failed, it ran for a quarter of an hour (FZK-Haus cut from its elements in
 * reverse, before its meshes were put in the model's order, #1133), and one synchronous call cannot be timed out.
 *
 * Here the lists are compared item by item, and the failure names the list, how many items differ, the first one, and
 * whether the two lists hold the same items in another order.
 */

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import type { Drawing2D } from '@ifc-lite/drawing-2d';

const LISTS = ['lines', 'cutPolygons', 'layerBaseCutPolygons', 'projectionPolygons'] as const;

/** A value as JSON, cut to a length a failure message can carry. */
function short(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 240 ? `${text.slice(0, 240)}...` : text;
}

/** Whether `a` and `b` hold the same items, each as often, in any order. */
function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  const texts = (list: readonly unknown[]) => list.map((item) => JSON.stringify(item) ?? '').sort();
  const ta = texts(a), tb = texts(b);
  return ta.every((text, i) => text === tb[i]);
}

/** How `actual` differs from `expected`, in one sentence; null when they are the same drawing (as `isDeepStrictEqual` tells). */
export function drawingDifference(actual: Drawing2D | null, expected: Drawing2D | null): string | null {
  if (!actual || !expected) return actual === expected ? null : `${actual ? 'a drawing' : 'no drawing'} against ${expected ? 'a drawing' : 'none'}`;
  for (const list of LISTS) {
    const a = actual[list], e = expected[list];
    if (!a || !e) {
      if (a === e) continue;
      return `${list}: ${a ? `${a.length} items` : 'absent'} against ${e ? `${e.length} items` : 'absent'}`;
    }
    if (a.length !== e.length) return `${list}: ${a.length} items against ${e.length}`;
    let first = -1, differ = 0;
    for (let i = 0; i < a.length; i++) {
      if (isDeepStrictEqual(a[i], e[i])) continue;
      if (first < 0) first = i;
      differ++;
    }
    if (first < 0) continue;
    const order = sameItems(a, e) ? '; the same items in another order' : '';
    return `${list}: ${differ} of ${a.length} differ, the first at ${first} (${short(a[first])} against ${short(e[first])})${order}`;
  }
  // What is left is small: the configuration, the bounds, the counts.
  const listed = new Set<string>(LISTS);
  const ra: Record<string, unknown> = { ...actual }, re: Record<string, unknown> = { ...expected };
  for (const key of new Set([...Object.keys(ra), ...Object.keys(re)])) {
    if (!listed.has(key) && !isDeepStrictEqual(ra[key], re[key])) return `${key}: ${short(ra[key])} against ${short(re[key])}`;
  }
  return null;
}

/** Fails with `drawingDifference` when `actual` is not the drawing `expected` is. */
export function assertSameDrawing(actual: Drawing2D | null, expected: Drawing2D | null, what = 'the drawing'): void {
  const difference = drawingDifference(actual, expected);
  if (difference !== null) assert.fail(`${what} differs. ${difference}`);
}
