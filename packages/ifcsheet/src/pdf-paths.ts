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
 * zeros dropped, `5.` for five). Not a NaN or an infinity: jsPDF refuses a NaN, and an infinity would write the text `Infinity` into the page.
 */
const hpf = (n: number): string => {
  if (!Number.isFinite(n)) throw new Error('A PDF coordinate is not a finite number.');
  return n.toFixed(16).replace(/0+$/, '');
};

/** Lines handed to jsPDF in one string at most: bounds the parts held while a very long pen is joined. */
const CHUNK = 8192;

/**
 * Where a path's points are given. `page`: in the document's unit from the page's top left, as jsPDF's own drawing
 * calls take them; each is scaled to points and flipped about the page's height here. `matrix`: in the units of a
 * matrix the caller has set on the page (jsPDF's advanced API, which svg2pdf draws in); each is written as it is.
 */
export type PathSpace = 'page' | 'matrix';

/**
 * Collects one page's operators and hands them to jsPDF a chunk at a time, in the order given. The app's issued PDF
 * writes a sheet's line work through it too (`apps/viewer/src/issue/pdf-direct.ts`).
 */
export class PathContent {
  private parts: string[] = [];
  private readonly k: number;
  private readonly h: number;
  private readonly flip: boolean;
  private readonly out: ContentOut;

  constructor(doc: jsPDF, space: PathSpace = 'page') {
    this.flip = space === 'page';
    this.k = this.flip ? doc.internal.scaleFactor : 1;
    // jsPDF flips y about the current page's height, in the document's unit (`transformScaleY`).
    this.h = doc.internal.pageSize.getHeight();
    this.out = doc.internal as unknown as ContentOut;
  }

  point(x: number, y: number, op: 'm' | 'l'): void {
    this.push(this.flip ? `${hpf(x * this.k)} ${hpf((this.h - y) * this.k)} ${op}` : `${hpf(x)} ${hpf(y)} ${op}`);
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
  const c = new PathContent(doc);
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
  const c = new PathContent(doc);
  for (const loops of regions) {
    for (const pts of loops) c.loop(pts);
    c.push(op);
  }
  c.flush();
}

/**
 * A PDF file identifier (`/ID`) as jsPDF's `setFileId` takes it: 32 hexadecimal digits. jsPDF answers any other text with a
 * random identifier, silently, so a caller that pins the identifier (two PDFs of one set, the same byte for byte) is told.
 */
export function pdfFileId(value: string): string {
  if (!/^[0-9a-fA-F]{32}$/.test(value)) throw new Error('A PDF file identifier is 32 hexadecimal digits.');
  return value.toUpperCase();
}

/**
 * `date` as a PDF date in UTC (`D:YYYYMMDDHHmmss+00'00'`), the text jsPDF's `setCreationDate` takes as it is. Given a
 * `Date`, jsPDF writes the machine's local time and offset, so one moment read two ways in two time zones and two files
 * that differ. None for a year jsPDF's own check of that text refuses (before 1970, after 2037).
 */
export function pdfDateUtc(date: Date): string | undefined {
  const year = date.getUTCFullYear();
  if (!(year >= 1970 && year <= 2037)) return undefined;
  const two = (n: number) => String(n).padStart(2, '0');
  return `D:${year}${two(date.getUTCMonth() + 1)}${two(date.getUTCDate())}${two(date.getUTCHours())}${two(date.getUTCMinutes())}${two(date.getUTCSeconds())}+00'00'`;
}
