/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A pen's path written into a byte buffer (`paper-path.ts`) is, byte for byte, the text the sheet wrote before with `toFixed(2)`
 * and joined strings: what the sheet shows, prints and exports (its SVG, the PDF made from it, the DXF read back from its paths)
 * does not change. The numbers that could make it differ are tested here: those on a hundredth's half and a unit in the last place
 * either side of it, negatives that round to nothing, -0, and numbers too large or not finite, which `toFixed` writes itself.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { drawingToScreen, type SectionAxisName, type ViewTransform } from '@/drafting/frame';
import { paperPath } from './paper-path';

type P = { x: number; y: number };

/** The text before this change: each point put on the paper, each of its numbers `toFixed(2)`, the pieces joined. */
const pt = (p: P, t: ViewTransform, axis: SectionAxisName) => { const s = drawingToScreen(p, t, axis); return `${s.x.toFixed(2)} ${s.y.toFixed(2)}`; };
const segmentsBefore = (segs: readonly (readonly [P, P])[], t: ViewTransform, axis: SectionAxisName) => segs.map(([a, b]) => `M${pt(a, t, axis)}L${pt(b, t, axis)}`).join('');
const ringsBefore = (rings: readonly (readonly P[])[], t: ViewTransform, axis: SectionAxisName) => rings.map((r) => `M${r.map((p) => pt(p, t, axis)).join('L')}Z`).join('');
const segmentsNow = (segs: readonly (readonly [P, P])[], t: ViewTransform, axis: SectionAxisName) => paperPath(t, axis).segments(segs, (s) => s[0], (s) => s[1]);

/** A plan's transform that hands every number on as it is, -0 included (-0 + -0 is -0, and v + -0 is v). */
const AS_GIVEN: ViewTransform = { scale: 1, x: -0, y: -0 };
/** A sheet's: 1:100 (10 paper mm a metre), the viewport's centre off the paper's origin. */
const SHEET: ViewTransform = { scale: 10, x: 420.37, y: 297.13 };
const AXES: readonly SectionAxisName[] = ['down', 'front', 'side'];

/** The double `by` units in the last place from `v`, away from zero for a positive `by` (from 0: the smallest positive double). */
const bits = new Float64Array(1);
const ints = new BigInt64Array(bits.buffer);
const step = (v: number, by: number): number => { bits[0] = v; ints[0] += BigInt(by); return bits[0]; };

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** Every number `v` is written as `toFixed(2)` writes it, as an x and as a y. */
function assertWrittenAsBefore(values: readonly number[]): void {
  for (const v of values) {
    const seg = [[{ x: v, y: 0.5 }, { x: -1.25, y: v }]] as const;
    assert.equal(segmentsNow(seg, AS_GIVEN, 'down'), segmentsBefore(seg, AS_GIVEN, 'down'), `${v} (${Object.is(v, -0) ? '-0' : v.toFixed(2)})`);
  }
}

describe('a pen\'s path written from bytes is the text the sheet wrote before (paper-path.ts)', () => {
  it('writes the numbers that decide it as toFixed(2) does', () => {
    assertWrittenAsBefore([
      0, -0, 0.004, 0.005, 0.0049999999, 0.0050000001, -0.004, -0.005, -0.001, -0.0049999, 0.01, -0.01,
      // Halves of a hundredth a double holds exactly: toFixed takes the larger, away from zero for a negative.
      0.125, 0.375, 0.625, 0.875, -0.125, -0.375, 1.125, 2.5, -2.5,
      // Halves it does not hold: the double is a hair either side, and that decides.
      1.005, 1.015, 1.255, 2.675, 8.345, 10.235, 0.995, 9.995, 99.995, 999.995, 123.455, -1.005, -2.675,
      // A hair past the margin within which toFixed itself is asked, either side of a half.
      0.125 + 1.5e-8, 0.125 - 1.5e-8, 0.125 + 0.5e-8, 0.125 - 0.5e-8, -(0.125 + 1.5e-8), -(0.125 - 1.5e-8),
      1234.5678, -1234.5678, 5e-324, -5e-324, 1e-7, 2.2250738585072014e-308,
      // Either side of the largest number written from its digits, and far past it.
      9999999.99, 9999999.994, 9999999.995, 9999999.996, 9999999.999, 1e7, -1e7, 1e7 + 0.125, 123456789.125, 4294967295.995,
      1e20, 1e21, -1e21, 1.7976931348623157e308, -1.7976931348623157e308, NaN, Infinity, -Infinity,
    ]);
  });

  it('writes a hundredth\'s half, and the doubles a unit or two in the last place either side of it, as toFixed(2) does', () => {
    const values: number[] = [];
    // The halves a double holds exactly (eighths) up to 200 mm, and the near halves ((2k + 1) / 200) up to 400 mm, both signs.
    for (let j = 1; j <= 1600; j += 2) values.push(j / 8);
    for (let k = 0; k < 40_000; k++) values.push((2 * k + 1) / 200);
    const around = values.flatMap((v) => [v, step(v, 1), step(v, -1), step(v, 2), step(v, -2)]);
    assertWrittenAsBefore([...around, ...around.map((v) => -v)]);
  });

  it('writes numbers of every size a sheet holds, of either sign, as toFixed(2) does', () => {
    const next = sequence(7);
    const values = Array.from({ length: 50_000 }, () => (next() < 0.5 ? -1 : 1) * next() * 10 ** (next() * 11 - 4));
    assertWrittenAsBefore(values);
  });

  it('puts segments and rings on the paper of every axis as before: none, a ring of one point, rings of many', () => {
    const next = sequence(19);
    const p = (): P => ({ x: (next() - 0.5) * 80, y: (next() - 0.5) * 30 });
    const segs = Array.from({ length: 2_000 }, () => [p(), p()] as const);
    const rings = [[], [p()], ...Array.from({ length: 200 }, () => Array.from({ length: 3 + Math.floor(next() * 9) }, p))];
    for (const axis of AXES) {
      assert.equal(segmentsNow(segs, SHEET, axis), segmentsBefore(segs, SHEET, axis), axis);
      assert.equal(paperPath(SHEET, axis).rings(rings), ringsBefore(rings, SHEET, axis), axis);
      assert.equal(segmentsNow([], SHEET, axis), '');
      assert.equal(paperPath(SHEET, axis).rings([]), '');
      assert.equal(paperPath(SHEET, axis).rings([[]]), 'MZ');
    }
  });

  it('writes a path longer than its buffer whole, and the path after it without a byte of the one before', () => {
    const next = sequence(23);
    const p = (): P => ({ x: (next() - 0.5) * 2000, y: (next() - 0.5) * 2000 });
    // About 2 MB of text: past the buffer's first size and past what it keeps between paths.
    const long = Array.from({ length: 60_000 }, () => [p(), p()] as const);
    const short = [[{ x: 1, y: 2 }, { x: 3, y: 4 }]] as const;
    const written = segmentsNow(long, SHEET, 'front');
    assert.ok(written.length > 1 << 20, 'the path is longer than the buffer kept between paths');
    assert.equal(written, segmentsBefore(long, SHEET, 'front'));
    assert.equal(segmentsNow(short, SHEET, 'front'), segmentsBefore(short, SHEET, 'front'));
  });
});
