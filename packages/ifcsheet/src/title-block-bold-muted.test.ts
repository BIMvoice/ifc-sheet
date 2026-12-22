/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Audit 2026-12-22.
 *
 * `printTitleBlock` (title-block-print.ts) pushes a cell's text as `{ at, text, size, angle, field }`: the item's `bold` and
 * `muted` are dropped. The app's sheet draws the same item bold and its captions grey (`TitleBlockGraphic.tsx`:
 * `fontWeight={item.bold ? 700 : undefined}`, `fill={item.muted ? '#52525b' : '#000'}`), so the PDF of `ifcsheet build` prints
 * the sheet number in the regular face and every caption as black as its value. `fitCell` has already sized the number for the
 * bold face.
 */

import { describe, expect, it } from 'vitest';
import { printTitleBlock } from './title-block-print.js';
import { standardTitleBlock } from './title-block-standard.js';

const lookup = (name: string): string => (name === 'SheetNumber' ? 'A-101' : name === 'Project' ? 'House' : '');
const printed = printTitleBlock(standardTitleBlock(), lookup, { x: 0, y: 0, w: 180, h: 50 }, false).texts;

describe('the engine\'s title block text', () => {
  it('sets the sheet number in bold, as the layout says and the app draws it', () => {
    expect(printed.find((t) => t.text === 'A-101')).toMatchObject({ field: 'SheetNumber', bold: true });
  });

  it('prints a caption in the caption\'s grey, not in the black of a value', () => {
    const caption = printed.find((t) => t.text === 'Project');
    const value = printed.find((t) => t.text === 'House');
    expect(caption).toBeDefined();
    expect(value).toBeDefined();
    expect(caption?.colour).toBe('#52525b');
    expect((value?.colour ?? '#000000').toLowerCase()).toBe('#000000');
  });
});
