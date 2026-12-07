/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One large element's section, chained into polygons (#863).
 *
 * A section through one 230,000-vertex element spent 98 s chaining its segments, without a word: each step of a chain
 * read every segment of the element, so the work grew with the square of its segments, and the drawing worker was
 * taken for dead after 71 s of silence. The chaining now finds the next segment in a grid of segment ends
 * (`segment-ends.ts`), and calls the heartbeat at every step. The grid must give the answer the full scan gave, ties
 * included, or the polygons would change.
 */

import { describe, it, expect } from 'vitest';
import { PolygonBuilder } from './polygon-builder.js';
import { SegmentEnds, type ChainSegment } from './segment-ends.js';
import { point2DDistance } from './math.js';
import type { CutSegment, Point2D } from './types.js';

/** The scan the grid replaces, as it was: every segment in order, a nearer end taken only when strictly nearer. */
function scan(segments: readonly ChainSegment[], point: Point2D, tolerance: number): number {
  let bestIdx = -1;
  let bestDist = tolerance;
  for (let i = 0; i < segments.length; i++) {
    if (segments[i].used) continue;
    const distStart = point2DDistance(segments[i].start, point);
    if (distStart < bestDist) { bestDist = distStart; bestIdx = i; }
    const distEnd = point2DDistance(segments[i].end, point);
    if (distEnd < bestDist) { bestDist = distEnd; bestIdx = i; }
  }
  return bestIdx;
}

/** A deterministic random sequence. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** `count` small squares side by side, one element: 4 segments each, shuffled, as a cut through a large mesh comes. */
function squares(count: number, rand: () => number): CutSegment[] {
  const out: CutSegment[] = [];
  const side = Math.ceil(Math.sqrt(count));
  for (let k = 0; k < count; k++) {
    const x = (k % side) * 0.3, y = Math.floor(k / side) * 0.3;
    const corners: Point2D[] = [{ x, y }, { x: x + 0.2, y }, { x: x + 0.2, y: y + 0.2 }, { x, y: y + 0.2 }];
    for (let c = 0; c < 4; c++) {
      const p0 = corners[c], p1 = corners[(c + 1) % 4];
      out.push({
        p0: { x: p0.x, y: 0, z: p0.y }, p1: { x: p1.x, y: 0, z: p1.y }, p0_2d: p0, p1_2d: p1,
        entityId: 7, ifcType: 'IfcBuildingElementProxy', modelIndex: 0, localMaxCoord: 1,
      });
    }
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

describe('a large element is chained into polygons without a long silence (#863)', () => {
  it('the grid of segment ends answers as the full scan did, ties and taken segments included', () => {
    const rand = random(863);
    const tolerance = 0.01;
    // Ends on a coarse lattice, so many lie at exactly the same distance from a query; some segments repeat.
    const at = () => ({ x: Math.round(rand() * 40) * 0.005, y: Math.round(rand() * 40) * 0.005 });
    const segments: ChainSegment[] = Array.from({ length: 600 }, () => ({ start: at(), end: at(), used: false }));
    for (let i = 0; i < 60; i++) segments.push({ ...segments[i * 7] });
    const ends = new SegmentEnds(segments, tolerance);
    let found = 0;
    for (let q = 0; q < 4000; q++) {
      const point = rand() < 0.5 ? at() : { x: rand() * 0.2, y: rand() * 0.2 };
      const expected = scan(segments, point, tolerance);
      expect(ends.nearest(point)).toBe(expected);
      if (expected !== -1) found++;
      if (expected !== -1 && rand() < 0.1) segments[expected].used = true;
      const first = segments.findIndex((s) => !s.used);
      expect(ends.firstUnused()).toBe(first);
    }
    expect(found).toBeGreaterThan(1000);
  });

  it('the heartbeat is called at every step of the chaining, not once for the whole element', () => {
    const segments = squares(2_000, random(1));
    let ticks = 0;
    const polygons = new PolygonBuilder().buildPolygons(segments, () => { ticks++; });
    expect(polygons).toHaveLength(2_000);
    // One step per segment chained; before #863 it was one call for the one element.
    expect(ticks).toBeGreaterThanOrEqual(segments.length);
  });

  it('chains an element of 40,000 segments in well under the time the full scan took', () => {
    const segments = squares(10_000, random(2));
    const start = performance.now();
    const polygons = new PolygonBuilder().buildPolygons(segments);
    const seconds = (performance.now() - start) / 1000;
    expect(polygons).toHaveLength(10_000);
    // The full scan took tens of seconds here; the grid takes a fraction of one.
    expect(seconds).toBeLessThan(5);
  });
});
