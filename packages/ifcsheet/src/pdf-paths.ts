/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The PDF's lines and filled regions written into the page's content stream a pen at a time, not a jsPDF call a point.
 *
 * jsPDF's `lines`, `path`, `moveTo` and `lineTo` keep one string per point in the page until the file is written: on a
 * large model that is millions of small strings held at once. Here a pen's paths are one string (a few, for a very long
 * pen), holding the very operators and numbers jsPDF writes: each run a `m`, its `l`s and its own `S`; each loop a `m`,
 * its `l`s and `h`, then the region's paint operator. The page's content is the same bytes, so it draws the same.
 */

import type { jsPDF } from 'jspdf';
import type { Polyline } from './sheet-graphic.js';

/** The part of jsPDF's `internal` its typings leave out: `write` appends a line to the current page's content. */
interface ContentOut { write(value: string): void }

/**
 * A number as jsPDF writes it in a content stream: its `hpf` at the default float precision (16 decimals, trailing
 * zeros dropped, `5.` for five). Not a NaN, as jsPDF refuses one.
 */
const hpf = (n: number): string => {
  if (Number.isNaN(n)) throw new Error('A PDF coordinate is not a number.');
  return n.toFixed(16).replace(/0+$/, '');
};

/** Lines handed to jsPDF in one string at most: bounds the parts held while a very long pen is joined. */
const CHUNK = 8192;

/** Collects one page's operators and hands them to jsPDF a chunk at a time, in the order given. */
class Content {
  private parts: string[] = [];
  private readonly k: number;
  private readonly h: number;
  private readonly out: ContentOut;

  constructor(doc: jsPDF) {
    this.k = doc.internal.scaleFactor;
    // jsPDF flips y about the current page's height, in the document's unit (`transformScaleY`).
    this.h = doc.internal.pageSize.getHeight();
    this.out = doc.internal as unknown as ContentOut;
  }

  point(x: number, y: number, op: 'm' | 'l'): void {
    this.push(`${hpf(x * this.k)} ${hpf((this.h - y) * this.k)} ${op}`);
  }

  push(line: string): void {
    this.parts.push(line);
    if (this.parts.length >= CHUNK) this.flush();
  }

  /** A loop as jsPDF's `path` writes it: to its first point, along to its last but one (the last repeats the first), closed. */
  loop(pts: Polyline): void {
    this.point(pts[0].x, pts[0].y, 'm');
    for (let i = 1; i < pts.length - 1; i++) this.point(pts[i].x, pts[i].y, 'l');
    this.push('h');
  }

  flush(): void {
    if (this.parts.length === 0) return;
    this.out.write(this.parts.join('\n'));
    this.parts = [];
  }
}

/**
 * Strokes each run of two or more points with the current pen, each its own path, as jsPDF's `lines(deltas, x, y, [1, 1], 'S')`
 * does: the points are walked by their differences from the first, so every number is the one jsPDF would write.
 */
export function strokeRuns(doc: jsPDF, runs: readonly Polyline[]): void {
  const c = new Content(doc);
  for (const pts of runs) {
    if (pts.length < 2) continue;
    let x = pts[0].x;
    let y = pts[0].y;
    c.point(x, y, 'm');
    for (let j = 1; j < pts.length; j++) {
      x = (pts[j].x - pts[j - 1].x) + x;
      y = (pts[j].y - pts[j - 1].y) + y;
      c.point(x, y, 'l');
    }
    c.push('S');
  }
  c.flush();
}

/**
 * Paints each region with the current fill (and pen, for `B`): its loops as one path, then `op`, as jsPDF's
 * `path(ops).fill()` (`f`), `.fillEvenOdd()` (`f*`) and `.fillStroke()` (`B`) write it.
 */
export function paintRegions(doc: jsPDF, regions: readonly (readonly Polyline[])[], op: 'f' | 'f*' | 'B'): void {
  const c = new Content(doc);
  for (const loops of regions) {
    for (const pts of loops) c.loop(pts);
    c.push(op);
  }
  c.flush();
}
