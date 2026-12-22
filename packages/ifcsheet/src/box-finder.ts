/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether a rectangle meets any of a set of boxes, asked millions of times: an elevation asks it for every mesh and every
 * triangle of the model against the boxes of its windows and doors (`occluders`), and going through every box for each was
 * 0.6 s of a large model's 28-sheet set. The boxes are put in a grid over their own extent, and a rectangle is tested against
 * the boxes of the cells it reaches only. The answer is the one the test against every box gives: a box is tested with the
 * same comparisons, and two ranges that meet share a cell.
 */

export interface FoundBox { x0: number; y0: number; x1: number; y1: number }

/** Cells a side: enough that a cell holds a few of a facade's hundreds of windows, few enough that a wide box is in few. */
const SIDE = 32;
/** Under this many boxes the grid costs more than it saves. */
const FEW = 8;

/** Whether the rectangle `x0..x1` by `y0..y1` meets one of `boxes` (their edges count), as `boxes.some(...)` would say. */
export function boxFinder(boxes: readonly FoundBox[]): (x0: number, y0: number, x1: number, y1: number) => boolean {
  const meets = (b: FoundBox, x0: number, y0: number, x1: number, y1: number) => x0 <= b.x1 && x1 >= b.x0 && y0 <= b.y1 && y1 >= b.y0;
  // A box with a coordinate that is not a number meets nothing.
  const real = boxes.filter((b) => !(Number.isNaN(b.x0) || Number.isNaN(b.x1) || Number.isNaN(b.y0) || Number.isNaN(b.y1)));
  if (real.length < FEW) return (x0, y0, x1, y1) => real.some((b) => meets(b, x0, y0, x1, y1));
  let ux0 = Infinity, uy0 = Infinity, ux1 = -Infinity, uy1 = -Infinity;
  for (const b of real) {
    // By its least and greatest, whichever way round the box is given: a rectangle that meets it reaches between them.
    for (const x of [b.x0, b.x1]) if (Number.isFinite(x)) { ux0 = Math.min(ux0, x); ux1 = Math.max(ux1, x); }
    for (const y of [b.y0, b.y1]) if (Number.isFinite(y)) { uy0 = Math.min(uy0, y); uy1 = Math.max(uy1, y); }
  }
  // No finite coordinate that way: any origin does, and every box is in every cell of it.
  if (!(ux1 >= ux0)) ux0 = ux1 = 0;
  if (!(uy1 >= uy0)) uy0 = uy1 = 0;
  // A cell's size; 1 where the boxes have no extent (or one too small to divide), so no coordinate is divided by zero.
  const sx = (ux1 - ux0) / SIDE > 0 ? (ux1 - ux0) / SIDE : 1, sy = (uy1 - uy0) / SIDE > 0 ? (uy1 - uy0) / SIDE : 1;
  // The cell of a coordinate, kept inside the grid: what lies beyond the boxes' extent is in the outermost cell, in order still.
  const cell = (v: number, from: number, size: number) => Math.min(SIDE - 1, Math.max(0, Math.floor((v - from) / size)));
  const cells: FoundBox[][] = Array.from({ length: SIDE * SIDE }, () => []);
  for (const b of real) {
    const i0 = cell(Math.min(b.x0, b.x1), ux0, sx), i1 = cell(Math.max(b.x0, b.x1), ux0, sx);
    const j0 = cell(Math.min(b.y0, b.y1), uy0, sy), j1 = cell(Math.max(b.y0, b.y1), uy0, sy);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * SIDE + i].push(b);
  }
  return (x0, y0, x1, y1) => {
    // A coordinate that is not a number meets nothing, and gives no cell: the loops do not run.
    const i0 = cell(Math.min(x0, x1), ux0, sx), i1 = cell(Math.max(x0, x1), ux0, sx);
    const j0 = cell(Math.min(y0, y1), uy0, sy), j1 = cell(Math.max(y0, y1), uy0, sy);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const held = cells[j * SIDE + i];
        for (let k = 0; k < held.length; k++) if (meets(held[k], x0, y0, x1, y1)) return true;
      }
    }
    return false;
  };
}
