/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Drawings in a grid: a sheet that says how many stand across it (`ProjectSheet.columns`) has them in rows of that many, read left to
 * right and top to bottom, each centred in its cell so the drawings of a row, and of a column, stand in line. A column is as wide as its
 * widest drawing and a row as high as its highest. A sheet that says nothing is laid out as a row or a column (`row-fit.ts`).
 */

import { GAP_MM, PLAN_MARK_ROOM_MM, TIGHT_GAP_MM, fitsScale, titleRoomOf } from './row-fit.js';

type Size = { w: number; h: number; titleRoom?: number };
/** The gap a grid is spread to when it has the room, paper mm: the row's gap and the room two facing plans keep for their marks. */
const GRID_GAP_MM = GAP_MM + 2 * PLAN_MARK_ROOM_MM;

/** The widths of the columns and the heights of the rows (the drawings alone, and with their titles), paper mm. */
export function gridCells(sizes: readonly Size[], scale: number, columns: number): { widths: number[]; drawn: number[]; heights: number[] } {
  const k = 1000 / scale;
  const widths: number[] = [], drawn: number[] = [], heights: number[] = [];
  sizes.forEach((s, i) => {
    const [c, r] = [i % columns, Math.floor(i / columns)];
    widths[c] = Math.max(widths[c] ?? 0, s.w * k);
    drawn[r] = Math.max(drawn[r] ?? 0, s.h * k);
    heights[r] = Math.max(heights[r] ?? 0, s.h * k + titleRoomOf(s));
  });
  return { widths, drawn, heights };
}

const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
/** The gap between and round `cells` in `room`: what is left over shared out, up to the widest. */
const gapFor = (cells: readonly number[], room: number): number => Math.min(GRID_GAP_MM, (room - sum(cells)) / (cells.length + 1));

/** Whether `sizes` (metres) fit in `area` at 1:`scale` in rows of `columns`. */
export function fitsGrid(sizes: readonly Size[], area: { w: number; h: number }, scale: number, columns: number): boolean {
  const { widths, heights } = gridCells(sizes, scale, columns);
  return gapFor(widths, area.w) >= TIGHT_GAP_MM && gapFor(heights, area.h) >= TIGHT_GAP_MM;
}

/** Whether `sizes` fit in `area`, the drawing area of `sheet`, at 1:`scale`, the way that sheet lays its drawings out: in its grid, else in a row or a column. */
export function fitsOnSheet(sizes: readonly Size[], sheet: { columns?: number }, area: { w: number; h: number }, scale: number): boolean {
  return sheet.columns ? fitsGrid(sizes, area, scale, sheet.columns) : fitsScale(sizes, area, scale);
}

/** The centre of each drawing of `sizes` in `area`, paper mm, the grid centred in it. */
export function gridPlaces(sizes: readonly Size[], area: { x: number; y: number; w: number; h: number }, scale: number, columns: number): { x: number; y: number }[] {
  const { widths, drawn, heights } = gridCells(sizes, scale, columns);
  const starts = (cells: readonly number[], from: number, room: number): number[] => {
    const gap = gapFor(cells, room);
    let at = from + (room - sum(cells) - gap * (cells.length - 1)) / 2;
    return cells.map((cell) => { const start = at; at += cell + gap; return start; });
  };
  const [lefts, tops] = [starts(widths, area.x, area.w), starts(heights, area.y, area.h)];
  return sizes.map((_, i) => {
    const [c, r] = [i % columns, Math.floor(i / columns)];
    return { x: lefts[c] + widths[c] / 2, y: tops[r] + drawn[r] / 2 };
  });
}
