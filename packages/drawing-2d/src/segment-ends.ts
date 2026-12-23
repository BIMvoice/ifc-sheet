/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ends of one element's cut segments, in a grid, so the polygon builder finds the segment that continues a chain
 * without reading every segment (#863). Reading them all made the chaining quadratic in the element's segments: a
 * section through one large mesh (a 230,000-vertex element) spent 98 s in it, silent, and the drawing worker was taken
 * for dead. The answer is the one the full scan gave, to the bit: see {@link SegmentEnds.nearest}.
 */

import type { CutSegment, Point2D } from './types.js';
import { point2DDistance } from './math.js';

export interface ChainSegment {
  start: Point2D;
  end: Point2D;
  used: boolean;
}

/** `segments` in the drawing's plane, none of them chained yet. */
export const segments2D = (segments: readonly CutSegment[]): ChainSegment[] => segments.map((s) => ({ start: s.p0_2d, end: s.p1_2d, used: false }));

export class SegmentEnds {
  /** Segment indices by grid cell of either end; a cell is twice the tolerance wide, so a match is in the 3 x 3 around it. */
  private readonly cells = new Map<string, number[]>();
  private readonly size: number;
  /** No segment before this one is unused: segments are only ever taken, never given back. */
  private cursor = 0;

  constructor(private readonly segments: readonly ChainSegment[], private readonly tolerance: number) {
    this.size = tolerance * 2;
    segments.forEach((segment, i) => {
      this.add(segment.start, i);
      this.add(segment.end, i);
    });
  }

  /** The first segment not yet used, or -1. */
  firstUnused(): number {
    while (this.cursor < this.segments.length && this.segments[this.cursor].used) this.cursor++;
    return this.cursor < this.segments.length ? this.cursor : -1;
  }

  /**
   * The unused segment with an end nearest `point`, closer than the tolerance, or -1. Of two as near, the one that
   * comes first: what scanning every segment in order and keeping only a strictly nearer one returns.
   */
  nearest(point: Point2D): number {
    let best = -1;
    let bestDist = this.tolerance;
    const cx = Math.floor(point.x / this.size), cy = Math.floor(point.y / this.size);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return -1;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const cell = this.cells.get(`${cx + dx},${cy + dy}`);
        if (!cell) continue;
        for (const i of cell) {
          const segment = this.segments[i];
          if (segment.used) continue;
          for (const dist of [point2DDistance(segment.start, point), point2DDistance(segment.end, point)]) {
            if (dist < bestDist || (dist === bestDist && best !== -1 && i < best)) {
              bestDist = dist;
              best = i;
            }
          }
        }
      }
    }
    return best;
  }

  private add(point: Point2D, i: number): void {
    const cx = Math.floor(point.x / this.size), cy = Math.floor(point.y / this.size);
    // An end at no finite place is never within the tolerance of anything.
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    const key = `${cx},${cy}`;
    const cell = this.cells.get(key);
    if (cell) cell.push(i);
    else this.cells.set(key, [i]);
  }
}
