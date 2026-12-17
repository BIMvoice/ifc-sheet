/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): a scale bar under a view's title reaches 13.8 mm under the drawing, past the 12 mm a set keeps there for
 * the title. With gaps tightened to 15 mm that is too close to the drawing below to rely on, so a viewport with a scale bar keeps the
 * room its bar needs (`barTitleRoom`), and one without keeps 12 mm, as before.
 */

import { describe, expect, it } from 'vitest';
import { drawingArea, placeViewports, rowGap, TITLE_ROOM_MM } from './drawing-set.js';
import { DEFAULT_SHEET_TYPE } from './title-block-standard.js';
import { textWidthEm } from './text-width.js';
import { viewTitleLayout } from './view-title.js';
import { barTitleRoom, titleScaleBar } from './viewport-marks.js';

const SIZE = DEFAULT_SHEET_TYPE.viewTitle;
const TEXT = 'Window head and lintel detail  1:20';

describe('the room a set keeps under a drawing with a scale bar (#557)', () => {
  it('is what a bar under the title reaches, plus a millimetre; a viewport without a bar keeps 12 mm', () => {
    expect(barTitleRoom(SIZE)).toBeGreaterThan(TITLE_ROOM_MM);
    const box = { x: 100, y: 100, w: 20, h: 30 };
    const bar = titleScaleBar({ box, title: viewTitleLayout(box, SIZE, '1', { text: TEXT, marks: [] }), text: TEXT, size: SIZE, scale: 20, locale: 'en' })!;
    expect(bar.bottom, 'the bar stands under the title').toBeGreaterThan(box.y + box.h + TITLE_ROOM_MM);
    expect(bar.bottom + 1).toBeLessThanOrEqual(box.y + box.h + barTitleRoom(SIZE));
  });

  it('on a portrait sheet with tightened gaps, the bar under the upper title is a whole gap clear of the drawing below', () => {
    const area = drawingArea({ paper: 'A3', orientation: 'portrait' });
    const scale = 100;
    const room = barTitleRoom(SIZE);
    // Two narrow drawings stacked as tall as the area allows with gaps under 25 mm: the upper one with a bar, the lower one without.
    let sizes: { w: number; h: number; titleRoom?: number }[] = [];
    let gap: number | null = null;
    for (let h = 10; h < 40; h += 0.05) {
      const s = [{ w: 2, h, titleRoom: room }, { w: 2, h }];
      const g = rowGap(s, area, scale);
      if (g === null) break;
      if (g < 20) { sizes = s; gap = g; }
    }
    expect(gap, 'a stack that needs tightened gaps').not.toBeNull();
    const [upper, lower] = placeViewports([{ id: 'a' }, { id: 'b' }], sizes, scale, { paper: 'A3', orientation: 'portrait' });
    const k = 1000 / scale;
    const box = { x: upper.x - (sizes[0].w * k) / 2, y: upper.y - (sizes[0].h * k) / 2, w: sizes[0].w * k, h: sizes[0].h * k };
    const bar = titleScaleBar({ box, title: viewTitleLayout(box, SIZE, '1', { text: TEXT, marks: [] }), text: TEXT, size: SIZE, scale, locale: 'en' })!;
    expect(bar.bottom, 'the bar stands under the title').toBeGreaterThan(box.y + box.h + TITLE_ROOM_MM);
    const below = lower.y - (sizes[1].h * k) / 2;
    expect(below - bar.bottom, `the bar is the row's ${gap} mm gap clear of the drawing below`).toBeGreaterThanOrEqual(gap! - 1e-9);
  });

  it('after the title, the bar starts clear of the title as the app draws it, in the reader\'s own sans face', () => {
    // The app sets a view title in `ui-sans-serif`; San Francisco drew "Detail 1 - Erdgeschoss  1:20" 48.7 mm wide at 3.5 mm, where
    // the engine's advance table says 44.6, and the bar's "0" stood 1 mm from the title's end. `textWidthEm` is the widest usual face.
    const text = 'Detail 1 - Erdgeschoss  1:20';
    const box = { x: 100, y: 100, w: 160, h: 30 };
    const title = viewTitleLayout(box, SIZE, '1', { text, marks: [] });
    const bar = titleScaleBar({ box, title, text, size: SIZE, scale: 20, locale: 'en' })!;
    const left = Math.min(...bar.shapes.solids.flat().map((p) => p.x));
    expect(left, 'the bar stands after the title, not under it').toBeGreaterThan(title.textX);
    expect(left - (title.textX + textWidthEm(text) * SIZE), 'clear space between the title and the bar').toBeGreaterThanOrEqual(4);
  });
});
