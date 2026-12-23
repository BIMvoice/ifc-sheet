/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Audit 2026-12-22.
 *
 * A scale bar's figures were written with two decimals (viewport-marks.ts, `bar`: `sheetNumber(locale, m, 2, { trim: true })`),
 * but `barHalfMetres` picks 0.025 m for a half when the bar has 50 to 100 mm at 1:1, or 25 to 50 mm at 1:2. The middle tick
 * then read "0.03" between "0" and "0.05 m": a figure that is not the distance it stands at.
 */

import { describe, expect, it } from 'vitest';
import { barHalfMetres, viewportMarks } from './viewport-marks.js';

const figures = (scale: number, w: number): number[] =>
  viewportMarks({ area: { x: 0, y: 0, w, h: 100 }, scale, arrowDegrees: null, bar: true, locale: 'en' }).texts.map((t) => Number.parseFloat(t.text));

describe('the figures of a scale bar at a detail scale', () => {
  it('the half the bar picks there is 25 mm of the model (what the figures must be able to write)', () => {
    expect(barHalfMetres(1, 75)).toBe(0.025);
    expect(barHalfMetres(2, 40)).toBe(0.025);
  });

  it('the middle figure is half the last one, at 1:1 in a 150 mm viewport and at 1:2 in an 80 mm one', () => {
    for (const [scale, w] of [[1, 150], [2, 80]] as const) {
      const [zero, half, whole] = figures(scale, w);
      expect(zero).toBe(0);
      expect(whole).toBeGreaterThan(0);
      expect(half * 2, `1:${scale}`).toBeCloseTo(whole, 9);
    }
  });

  it('is written in the locale, and the usual scales read as before', () => {
    const texts = (scale: number, locale: 'en' | 'ro') => viewportMarks({ area: { x: 0, y: 0, w: 150, h: 100 }, scale, arrowDegrees: null, bar: true, locale }).texts.map((t) => t.text);
    expect(texts(1, 'ro')).toEqual(['0', '0,025', '0,05 m']);
    expect(texts(100, 'en')).toEqual(['0', '2.5', '5 m']);
  });
});
