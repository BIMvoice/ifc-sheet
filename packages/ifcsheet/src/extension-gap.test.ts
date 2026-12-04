/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */


/**
 * The extension lines of a new project's dimensions stand 2 mm off the object on paper (meeting of 1 December 2026, #976): at the
 * old 1 mm the gap was changed on every project. A project's own saved style keeps the gap it was saved with.
 */

import { describe, expect, it } from 'vitest';
import { dimLayoutOptions } from './dimension-figure.js';
import { linearLayout } from './dimension-layout.js';
import { DEFAULT_DIM_STYLE } from './draft-styles.js';
import { readDimStyles } from './standards-read.js';

describe('the extension line gap of a new project (#976)', () => {
  it('starts each extension line 2 mm on paper from the measured point', () => {
    const paperUnit = 0.1; // 1:100, a paper millimetre is 0.1 m of drawing
    const layout = linearLayout({ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 1 }, 'aligned', undefined, dimLayoutOptions(DEFAULT_DIM_STYLE, paperUnit, 'en'));
    const [first] = layout.lines;
    expect(Math.hypot(first.a.x, first.a.y)).toBeCloseTo(2 * paperUnit, 9);
  });

  it('keeps the gap a project saved with its Standard style', () => {
    const [standard] = readDimStyles({ dimStyles: [{ ...DEFAULT_DIM_STYLE, extGap: 1 }] });
    expect(standard.extGap).toBe(1);
  });
});
