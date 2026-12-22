/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether a row of drawings fits a sheet's drawing area at a scale, and the gap it is laid out with. The gap between the
 * drawings and round them is 25 mm. A row that misses by a little at that gap is tightened, down to 15 mm, before it is
 * given a larger paper or a coarser scale, never to draw it finer than 1:100 (#557: model A's two 25 m plans needed 575 mm
 * of A2's 574 and took the whole set to A1). The choice of paper and scale and the placement read the same gap, so a
 * tightened row is placed as it was fitted.
 *
 * Two or more drawings that do not fit side by side on a landscape area at 1:100 or coarser, even tightened, are
 * stacked one above the other when that fits, before a larger paper or a coarser scale (2026-12-17 reprint: model B's and
 * model C's 43 m plans side by side needed 955 mm of A1's 821 and took both sets to A0; stacked they need 490 x 503 mm of
 * its 821 x 524). As with the gap, never to draw finer than 1:100.
 */

/** Space between two drawings on a sheet, paper mm. */
export const GAP_MM = 25;
/** The least space a row is tightened to before it takes a larger paper or a coarser scale, paper mm. */
export const TIGHT_GAP_MM = 15;
/** Gaps are tightened only at this scale and coarser: to keep a row at 1:100 on its paper, never to draw it finer than that. */
const TIGHTEN_FROM_SCALE = 100;
/**
 * Paper mm a plan keeps clear on each side in a row, when the row has the space, for the marks outside its building: a section line
 * runs 6.5 mm past the walls and its "n / sheet" about 5.5 mm past that, so across the 25 mm gap the facing marks of two plans met
 * ("2 / A-301 2 / A-301" on the federated pair's and bloc P+4's A-101).
 */
export const PLAN_MARK_ROOM_MM = 5;
/** Room under a drawing for its title, paper mm. */
export const TITLE_ROOM_MM = 12;

/** Drawings sit side by side on a landscape area and one above the other on a portrait one. */
export type Arrangement = 'row' | 'column';
export const arrangementOf = (area: { w: number; h: number }): Arrangement => (area.h > area.w ? 'column' : 'row');

/** A drawing's size, metres, and the paper mm it keeps under it for its title: `TITLE_ROOM_MM` unless it says more (a scale bar under the title, `barTitleRoom`). */
type Size = { w: number; h: number; titleRoom?: number };
/** The room a drawing keeps under it for its title, paper mm. */
export const titleRoomOf = (s: Size): number => s.titleRoom ?? TITLE_ROOM_MM;

function fitsWithGap(sizes: readonly Size[], area: Size, scale: number, gap: number, arrangement: Arrangement): boolean {
  const k = 1000 / scale;
  if (arrangement === 'column') {
    const width = Math.max(0, ...sizes.map((s) => s.w * k)) + gap * 2;
    const height = sizes.reduce((sum, s) => sum + s.h * k + titleRoomOf(s), 0) + gap * (sizes.length + 1);
    return width <= area.w && height <= area.h;
  }
  const width = sizes.reduce((sum, s) => sum + s.w * k, 0) + gap * (sizes.length + 1);
  const height = Math.max(0, ...sizes.map((s) => s.h * k + titleRoomOf(s))) + gap * 2;
  return width <= area.w && height <= area.h;
}

/** How `sizes` (metres) are laid out in `area` at 1:`scale`, and with what gap; null when they do not fit. */
export interface RowFit {
  arrangement: Arrangement;
  gap: number;
}

function gapIn(sizes: readonly Size[], area: Size, scale: number, arrangement: Arrangement): number | null {
  const least = scale >= TIGHTEN_FROM_SCALE ? TIGHT_GAP_MM : GAP_MM;
  for (let gap = GAP_MM; gap >= least; gap--) if (fitsWithGap(sizes, area, scale, gap, arrangement)) return gap;
  return null;
}

/**
 * How `sizes` (metres) fit in `area` at 1:`scale`: as the area's shape asks (side by side on a landscape area, stacked on a
 * portrait one) at 25 mm, or at 1:100 and coarser the widest whole millimetre down to 15; failing that, at 1:100 and coarser,
 * several drawings on a landscape area stacked. Null when none fits.
 */
export function rowFit(sizes: readonly Size[], area: Size, scale: number): RowFit | null {
  const natural = arrangementOf(area);
  const gap = gapIn(sizes, area, scale, natural);
  if (gap !== null) return { arrangement: natural, gap };
  if (natural === 'column' || sizes.length < 2 || scale < TIGHTEN_FROM_SCALE) return null;
  const stacked = gapIn(sizes, area, scale, 'column');
  return stacked === null ? null : { arrangement: 'column', gap: stacked };
}

/** The gap `sizes` (metres) are laid out with in `area` at 1:`scale` (`rowFit`); null when they do not fit. */
export function rowGap(sizes: readonly Size[], area: Size, scale: number): number | null {
  return rowFit(sizes, area, scale)?.gap ?? null;
}

/** Whether `sizes` (metres) fit in `area` at 1:`scale`, side by side or stacked (`rowFit`), the gap tightened if need be. */
export function fitsScale(sizes: readonly Size[], area: Size, scale: number): boolean {
  return rowFit(sizes, area, scale) !== null;
}
