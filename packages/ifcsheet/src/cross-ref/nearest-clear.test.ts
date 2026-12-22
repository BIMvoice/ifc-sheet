/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An elevation mark's place along its side (`nearestClearShift`) is exactly the one the search it replaced gave: that search,
 * copied below as it stood in `elevationMarkDrafts`, sorted every place it could try by distance and tested each against every
 * box in the band. The marks stand where they stood, so every sheet, PDF and DXF is the same. Scenes on a quarter-metre grid make
 * many places come out exactly as near on either side, and many end exactly on a corner of the side.
 */

import { describe, expect, it } from 'vitest';
import { boxesOverlap, type CrossRefBox } from './boxes.js';
import { nearestClearShift, type SlideAlong } from './nearest-clear.js';

/** The search before this change, `nearestClear` in `elevation-marks.ts`, for one start box, as it was. */
function sortedSearch({ box, horizontal, sideLo, sideHi, margin, taken }: SlideAlong): number | undefined {
  const lo = horizontal ? box.x0 : box.y0;
  const hi = horizontal ? box.x1 : box.y1;
  const reachLo = Math.min(lo, sideLo) - margin, reachHi = Math.max(hi, sideHi) + margin;
  const near = taken.filter((t) => horizontal
    ? box.y0 - margin < t.y1 && box.y1 + margin > t.y0 && reachLo < t.x1 && reachHi > t.x0
    : box.x0 - margin < t.x1 && box.x1 + margin > t.x0 && reachLo < t.y1 && reachHi > t.y0);
  const clear = (shift: number): boolean => {
    if (shift !== 0 && (lo + shift < sideLo || hi + shift > sideHi)) return false;
    const b = horizontal ? { ...box, x0: box.x0 + shift, x1: box.x1 + shift } : { ...box, y0: box.y0 + shift, y1: box.y1 + shift };
    return near.every((t) => !boxesOverlap(b, t, margin));
  };
  const candidates = taken.flatMap((t) => (horizontal ? [t.x0 - margin - hi, t.x1 + margin - lo] : [t.y0 - margin - hi, t.y1 + margin - lo]));
  return [0, ...candidates].sort((a, b) => Math.abs(a) - Math.abs(b)).find(clear);
}

/** Both searches' answer, which must be the same. */
function bothGive(scene: SlideAlong): number | undefined {
  const old = sortedSearch(scene);
  expect(nearestClearShift(scene)).toBe(old);
  return old;
}

// A mark 2 m wide on a north side, a box in the middle of its band, and a box off the band whose low edge is still a place tried.
const mark: CrossRefBox = { x0: -1, y0: 0, x1: 1, y1: 1 };
const middle: CrossRefBox = { x0: -0.5, y0: 0, x1: 0.5, y1: 1 }; // in the way where the mark starts; cleared 2 m either way
const offBand: CrossRefBox = { x0: 3.5, y0: 10, x1: 4, y1: 11 }; // in no one's way, but its low edge less the margin puts the mark 2 m along
const slide = (taken: CrossRefBox[], side: [number, number] = [-10, 10], box = mark): SlideAlong =>
  ({ box, horizontal: true, sideLo: side[0], sideHi: side[1], margin: 0.5, taken });

describe('an elevation mark sliding along its side', () => {
  it('takes, of two places as near, the one tried first', () => {
    // The box in the middle offers -2 (its low edge) before +2 (its high edge); a box taken earlier that offers +2 wins the tie.
    expect(bothGive(slide([middle]))).toBe(-2);
    expect(bothGive(slide([offBand, middle]))).toBe(2);
    expect(bothGive(slide([middle, offBand]))).toBe(-2);
  });

  it('keeps a place that ends exactly on a corner of the side, and refuses one past it', () => {
    expect(bothGive(slide([middle], [-3, 10]))).toBe(-2); // the mark's low end lands on the corner at -3
    expect(bothGive(slide([middle], [-2.5, 3]))).toBe(2); // -2 would pass the corner at -2.5; +2 ends on the one at 3
    expect(bothGive(slide([middle], [-2.5, 2.5]))).toBeUndefined();
  });

  it('starting past a corner, takes a place a box off the band offers', () => {
    // The mark reaches 0.5 m past the side's low corner: the place past the box in its way is still past the corner, and the
    // nearest place inside the side is the one the box off the band offers.
    const pastCorner: CrossRefBox = { x0: -0.5, y0: 0, x1: 1.5, y1: 1 };
    const inTheWay: CrossRefBox = { x0: -1.5, y0: 0, x1: -0.75, y1: 1 };
    const off: CrossRefBox = { x0: 3, y0: 10, x1: 3.5, y1: 11 };
    expect(bothGive(slide([off, inTheWay], [0, 10], pastCorner))).toBe(1);
    expect(bothGive(slide([inTheWay], [0, 10], pastCorner))).toBeUndefined();
  });

  it('finds no place when a strip fills the band, and stays where it starts one step out', () => {
    const strip: CrossRefBox = { x0: -Infinity, y0: 0.25, x1: Infinity, y1: 0.5 };
    expect(bothGive(slide([strip, middle]))).toBeUndefined();
    expect(bothGive(slide([strip, middle], [-10, 10], { ...mark, y0: 1.5, y1: 2.5 }))).toBe(0);
  });

  it('gives the place the sorted search gave, scene by scene', () => {
    const all = scenes(1500);
    const differ: string[] = [];
    const ends = { inPlace: 0, below: 0, above: 0, none: 0 };
    all.forEach((scene, i) => {
      const want = sortedSearch(scene), got = nearestClearShift(scene);
      if (!Object.is(want, got) && differ.length < 5) differ.push(`scene ${i}: the sorted search gave ${String(want)}, this ${String(got)}`);
      if (want === undefined) ends.none++;
      else if (want === 0) ends.inPlace++;
      else if (want < 0) ends.below++;
      else ends.above++;
    });
    expect(differ).toEqual([]);
    // The scenes reach every way a search ends: in place, slid either way, and with no place clear.
    for (const [end, count] of Object.entries(ends)) expect(count, end).toBeGreaterThan(0);
  });
});

/** A seeded generator (mulberry32): the same scenes every run, so a failure names a scene that comes back. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `count` scenes, each at four steps out (the mark lifted away from the building, as `elevationMarkDrafts` tries when the side is
 * taken). Most numbers sit on a quarter-metre grid, so places tie and land exactly on corners; boxes come in the band, beside it
 * and far off it; some are mirrored about the mark's middle (two places exactly as near), some end where a place puts the mark on
 * a corner, some are taken twice, and a few are strips or empty boxes with infinite edges.
 */
function scenes(count: number): SlideAlong[] {
  const next = seeded(619);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!;
  const at = (lo: number, hi: number): number => {
    const v = lo + next() * (hi - lo);
    return next() < 0.75 ? Math.round(v * 4) / 4 : v;
  };
  const out: SlideAlong[] = [];
  for (let s = 0; s < count; s++) {
    const horizontal = next() < 0.5;
    const rect = (a0: number, a1: number, c0: number, c1: number): CrossRefBox => (horizontal ? { x0: a0, x1: a1, y0: c0, y1: c1 } : { x0: c0, x1: c1, y0: a0, y1: a1 });
    const margin = pick([0, 0.25, 0.5, 0.3]);
    const narrow = next() < 0.15;
    const sideLo = narrow ? at(-1, 0) : at(-12, -1), sideHi = narrow ? at(0, 1) : at(1, 12);
    const width = pick([0.5, 1, 2, 2.25, 1.7]);
    // Where the mark starts: the middle of the side, flush with either corner, or anywhere (past a corner too).
    const where = next();
    const lo = where < 0.6 ? Math.round(((sideLo + sideHi) / 2 - width / 2) * 4) / 4 : where < 0.7 ? sideLo : where < 0.8 ? sideHi - width : at(sideLo - 2, sideHi);
    const hi = lo + width;
    const across0 = at(-2, 2), across1 = across0 + pick([0.5, 1, 1.25]);
    const taken: CrossRefBox[] = [];
    const n = pick([0, 1, 2, 5, 20, 60, 200]);
    for (let i = 0; i < n; i++) {
      const band = next();
      const a0 = at(sideLo - 4, sideHi + 4), a1 = a0 + pick([0.25, 0.5, 1, 1.5, next() * 3]);
      const c0 = band < 0.6 ? at(across0 - 1, across1 + 0.5) : band < 0.9 ? at(across0 - 4, across1 + 4) : at(-40, 40);
      const c1 = c0 + pick([0.25, 0.5, 1, 3]);
      taken.push(rect(a0, a1, c0, c1));
      const extra = next();
      if (extra < 0.2) taken.push(rect(lo + hi - a1, lo + hi - a0, c0, c1));
      else if (extra < 0.3) taken.push(rect(sideHi + margin, sideHi + margin + 1, c0, c1), rect(sideLo - margin - 1, sideLo - margin, c0, c1));
      else if (extra < 0.35) taken.push({ ...taken[taken.length - 1]! });
      else if (extra < 0.37) taken.push(rect(-Infinity, Infinity, c0, c1));
      else if (extra < 0.38) taken.push({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    }
    for (let step = 0; step < 4; step++) {
      const lift = step * Math.max(margin, 0.25);
      out.push({ box: rect(lo, hi, across0 + lift, across1 + lift), horizontal, sideLo, sideHi, margin, taken });
    }
  }
  return out;
}
