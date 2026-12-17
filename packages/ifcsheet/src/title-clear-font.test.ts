/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #557: a view's title keeps clear of the section and elevation marks under its drawing. The app sets the title in the reader's own
 * sans face (`ui-sans-serif`): San Francisco drew "Detail 1 - Erdgeschoss  1:20" 48.7 mm wide at 3.5 mm, where the engine's advance
 * table says 44.6. A mark standing just past the table's end of the title was printed over by the title's last characters on screen.
 * The title's end is measured in the widest usual sans face (`textWidthEm`), as the scale bar after a title is.
 */

import { describe, expect, it } from 'vitest';
import { TITLE_MARK_GAP_MM } from './title-clear.js';
import { tableWidthEm } from './text-advance.js';
import { textWidthEm } from './text-width.js';
import { viewTitleLayout } from './view-title.js';

const SIZE = 3.5;
const TEXT = 'Detail 1 - Erdgeschoss  1:20';
/** The width San Francisco gave the title in the app, mm (measured with `getBBox` on the sheet). */
const APP_WIDTH_MM = 48.7;

describe('a long title beside a section mark, in the app\'s font (#557)', () => {
  const box = { x: 100, y: 100, w: 120, h: 40 };
  const level = box.y + box.h + SIZE + 1.5;
  // A section mark's label on the title's line, starting 1 mm past where the advance table ends the title: inside what the app draws.
  const x0 = box.x + tableWidthEm(TEXT) * SIZE + TITLE_MARK_GAP_MM + 1;
  const mark = { x0, x1: x0 + 12, y0: level - 3, y1: level + 1 };

  it('the mark stands where the app draws the title\'s last characters', () => {
    expect(mark.x0).toBeLessThan(box.x + APP_WIDTH_MM);
    expect(textWidthEm(TEXT) * SIZE, 'the widest usual face covers what the app drew').toBeGreaterThanOrEqual(APP_WIDTH_MM);
  });

  it('the title moves down under the mark rather than run into it', () => {
    const title = viewTitleLayout(box, SIZE, undefined, { text: TEXT, marks: [mark] });
    expect(title.baseline - SIZE, 'the top of the title\'s letters').toBeGreaterThanOrEqual(mark.y1 + TITLE_MARK_GAP_MM - 1e-9);
  });
});
