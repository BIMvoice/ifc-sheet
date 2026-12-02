/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The plane geometry of the drawing check (#994): what a printed text fills, as the turned box `textPaperBox` (`title-clear.ts`) takes
 * the corners of, and whether it meets another text, a line or a rectangle. Paper millimetres, y running down the sheet. Boxes are
 * shrunk by `TOUCH_MM` first, so two things that only touch are not found to overlap. Pure.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import type { SheetText } from './sheet-graphic.js';
import { tableWidthEm } from './text-advance.js';
import type { PaperBox } from './title-clear.js';

/** What two things may overlap by before they are said to overlap, paper mm. */
export const TOUCH_MM = 0.1;

/** A printed text's box in its own frame: x along the text, y down from the top of the letters to the baseline. */
export interface TextFrame {
  at: Point2D;
  cos: number;
  sin: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The frame of `t`, shrunk by `shrink` on every side: its width from the engine's table, its height the text height above the baseline. */
export function textFrame(t: Pick<SheetText, 'at' | 'text' | 'size' | 'align' | 'angle'>, shrink = TOUCH_MM): TextFrame {
  const w = tableWidthEm(t.text) * t.size;
  const x = t.align === 'center' ? -w / 2 : t.align === 'right' ? -w : 0;
  const a = ((t.angle ?? 0) * Math.PI) / 180;
  return { at: t.at, cos: Math.cos(a), sin: Math.sin(a), x0: x + shrink, x1: x + w - shrink, y0: -t.size + shrink, y1: -shrink };
}

/** The four corners of a frame on the paper (the same turn as `textPaperBox`), in order round it. */
export function frameCorners(f: TextFrame): Point2D[] {
  return [[f.x0, f.y0], [f.x1, f.y0], [f.x1, f.y1], [f.x0, f.y1]].map(([cx, cy]) => ({ x: f.at.x + cx * f.cos + cy * f.sin, y: f.at.y - cx * f.sin + cy * f.cos }));
}

export function boxOfPoints(pts: readonly Point2D[]): PaperBox {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1 };
}

export const boxesMeet = (a: PaperBox, b: PaperBox): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
export const boxCentre = (b: PaperBox): Point2D => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
export const shrunk = (b: PaperBox, m: number): PaperBox => ({ x0: b.x0 + m, y0: b.y0 + m, x1: b.x1 - m, y1: b.y1 - m });

/** Whether two convex polygons overlap, by the separating axis along each side of each. */
export function polygonsMeet(a: readonly Point2D[], b: readonly Point2D[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const [nx, ny] = [q.y - p.y, p.x - q.x];
      const span = (pts: readonly Point2D[]): [number, number] => {
        const d = pts.map((r) => r.x * nx + r.y * ny);
        return [Math.min(...d), Math.max(...d)];
      };
      const [a0, a1] = span(a), [b0, b1] = span(b);
      if (a1 <= b0 || b1 <= a0) return false;
    }
  }
  return true;
}

/** Whether the segment `a`-`b` passes through `box` (Liang-Barsky). */
export function segmentMeetsRect(a: Point2D, b: Point2D, box: PaperBox): boolean {
  if (!(box.x0 < box.x1 && box.y0 < box.y1)) return false;
  let [t0, t1] = [0, 1];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  for (const [p, q] of [[-dx, a.x - box.x0], [dx, box.x1 - a.x], [-dy, a.y - box.y0], [dy, box.y1 - a.y]] as const) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; t0 = Math.max(t0, r); } else { if (r < t0) return false; t1 = Math.min(t1, r); }
  }
  return true;
}

/** Whether the segment `a`-`b` passes through the text frame (Liang-Barsky in the frame's own axes). */
export function segmentMeetsFrame(a: Point2D, b: Point2D, f: TextFrame): boolean {
  const local = (p: Point2D): Point2D => ({ x: (p.x - f.at.x) * f.cos - (p.y - f.at.y) * f.sin, y: (p.x - f.at.x) * f.sin + (p.y - f.at.y) * f.cos });
  return segmentMeetsRect(local(a), local(b), { x0: f.x0, y0: f.y0, x1: f.x1, y1: f.y1 });
}

/** Each segment of `runs` with its box (a run of one point is a segment of no length). */
export function* segmentsOf(runs: readonly (readonly Point2D[])[]): Generator<{ a: Point2D; b: Point2D; box: PaperBox }> {
  for (const run of runs) {
    if (run.length === 1) yield { a: run[0], b: run[0], box: boxOfPoints(run) };
    for (let i = 1; i < run.length; i++) yield { a: run[i - 1], b: run[i], box: boxOfPoints([run[i - 1], run[i]]) };
  }
}
