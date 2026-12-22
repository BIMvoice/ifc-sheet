/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How far an elevation mark slides along its side of the building to stand clear of what is already on the plan
 * (`elevationMarkDrafts`). Pure. The rule is the one the marks were always placed by; what changed is the cost of finding the
 * answer: the search used to sort every place it could try and test each against every box in the band, again at every step out,
 * a share of every plan sheet's drawing on a large model (`scripts/perf/README.md`, "Plan marks placed without sorting").
 */

import type { CrossRefBox } from './boxes.js';

export interface SlideAlong {
  /** The mark's box where it starts, before any shift. */
  box: CrossRefBox;
  /** Whether the mark slides along x (a north or south side) or along y (east or west). */
  horizontal: boolean;
  /** The side's ends along that axis: a mark slides along its own facade, not past the building's corners. */
  sideLo: number;
  sideHi: number;
  /** Clear space kept round the mark. */
  margin: number;
  /** What is already on the plan, in the order it was taken. */
  taken: readonly CrossRefBox[];
}

/**
 * Whether one of `boxes` is in the way of a box whose low end less the margin is `p` and whose high end plus the margin is `q`,
 * along x (`horizontal`) or y: whether one has its low end below `q` and its high end above `p`, the two comparisons
 * `boxesOverlap` makes along that axis. The boxes are sorted by their low end, each kept with the highest high end up to it, so
 * the boxes whose low end is below `q` are a run from the start, found by halving, and one of them reaches above `p` exactly when
 * the highest of their high ends does. Only the boxes' own numbers are compared: nothing is rounded on the way. A NaN end would
 * break the sort; the caller's band filter lets none through (every comparison with NaN is false).
 */
function blockedAlong(boxes: readonly CrossRefBox[], horizontal: boolean): (p: number, q: number) => boolean {
  const low = (b: CrossRefBox): number => (horizontal ? b.x0 : b.y0);
  const high = (b: CrossRefBox): number => (horizontal ? b.x1 : b.y1);
  const sorted = [...boxes].sort((a, b) => low(a) - low(b));
  const lows = Float64Array.from(sorted, low);
  const highest = new Float64Array(sorted.length);
  sorted.forEach((b, i) => { highest[i] = Math.max(i > 0 ? highest[i - 1]! : -Infinity, high(b)); });
  return (p, q) => {
    // After the loop, the first `n` boxes are those whose low end is below `q`.
    let n = 0, z = lows.length;
    while (n < z) {
      const m = (n + z) >>> 1;
      if (lows[m]! < q) n = m + 1;
      else z = m;
    }
    return n > 0 && highest[n - 1]! > p;
  };
}

/**
 * The shift along the side, drawing metres, that puts the mark nearest to where it starts and clear of `taken` by `margin`
 * without leaving the side; undefined when no place tried is clear (the mark then steps further out and tries again).
 *
 * The places tried are no shift, then, for each box of `taken` in order, the shift that puts the mark just past its low edge
 * and the one that puts it just past its high edge. The search this replaces sorted all of them by distance (a stable sort, so of
 * two as near the one tried first comes first) and took the first that was clear. This returns exactly its shift for every input
 * without a NaN coordinate, because:
 * - The places are the same doubles, worked out by the same expressions (`t.x0 - margin - hi`, `t.x1 + margin - lo`).
 * - "Clear" is the same test. The side test is the same expression, `lo + shift < sideLo || hi + shift > sideHi`, skipped for no
 *   shift, so a place that ends exactly on a corner of the side is still allowed and one a rounding past it is not. The overlap
 *   test makes `boxesOverlap`'s four comparisons on the same numbers: the two across the side do not depend on the shift and are
 *   the ones the band filter makes (`near`), so they hold for every box in it; the two along it are `blockedAlong`'s.
 * - The winner is the same. No shift comes first in the sort (nothing is nearer), so it is tested first and returned if clear.
 *   Then the places are walked in the order they were tried and one replaces the place kept only when it is strictly nearer, so
 *   of two as near (a mark exactly between two boxes, a box taken twice) the earlier stays, as the stable sort kept it first.
 *   "Nearer" means what the sort's comparator meant: `Math.abs(a) - Math.abs(b)` is 0 only for equal distances, and for two
 *   infinite ones it is NaN, which a sort reads as equal; so a first infinite place may be kept, and only a finite one replaces it.
 *   A place no nearer than the one kept is not tested at all.
 * A NaN coordinate (which no drawing makes) left the old sort's order to the engine; here a NaN place is never taken.
 */
export function nearestClearShift({ box, horizontal, sideLo, sideHi, margin, taken }: SlideAlong): number | undefined {
  const lo = horizontal ? box.x0 : box.y0;
  const hi = horizontal ? box.x1 : box.y1;
  // Only a box that meets the band the mark slides in can stop it: the mark keeps its place across the side, and along it
  // stays where it starts or within the side. Every other box clears every shift, so leaving it out changes no answer.
  const reachLo = Math.min(lo, sideLo) - margin, reachHi = Math.max(hi, sideHi) + margin;
  const near = taken.filter((t) => horizontal
    ? box.y0 - margin < t.y1 && box.y1 + margin > t.y0 && reachLo < t.x1 && reachHi > t.x0
    : box.x0 - margin < t.x1 && box.x1 + margin > t.x0 && reachLo < t.y1 && reachHi > t.y0);
  const blocked = blockedAlong(near, horizontal);
  const clear = (shift: number): boolean => {
    if (shift !== 0 && (lo + shift < sideLo || hi + shift > sideHi)) return false;
    return !blocked(lo + shift - margin, hi + shift + margin);
  };
  if (clear(0)) return 0;
  let best: number | undefined;
  let bestDistance = Infinity;
  for (let i = 0; i < 2 * taken.length; i++) {
    const t = taken[i >> 1]!;
    // Just past one of its edges, either side: its low edge first, then its high one.
    const shift = i % 2 === 0 ? (horizontal ? t.x0 : t.y0) - margin - hi : (horizontal ? t.x1 : t.y1) + margin - lo;
    const distance = Math.abs(shift);
    if ((distance < bestDistance || (best === undefined && distance === Infinity)) && clear(shift)) {
      best = shift;
      bestDistance = distance;
    }
  }
  return best;
}
