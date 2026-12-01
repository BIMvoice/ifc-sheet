/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A turned text of a sheet lies in the PDF along its own direction about its anchor: an upright dimension figure is centred on its line. */

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProjectDocument, ProjectSheet } from './document.js';
import { exportPdf } from './export.js';
import { sheetGraphic, type SheetText } from './sheet-graphic.js';

const PT_MM = 25.4 / 72;
const A3_H = 297;
const SHEET: ProjectSheet = { id: 's', number: 'A-101', name: 'Plan', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [] };
const DOC: ProjectDocument = { name: 'House', models: [], sheets: [SHEET], views: [] };

/** Start, middle and end of the text on the paper (mm, y down), as the PDF holds them. */
async function placed(text: SheetText): Promise<Record<'start' | 'middle' | 'end', { x: number; y: number }>> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const fonts = `${join(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'standard_fonts')}/`;
  const task = pdfjs.getDocument({ data: await exportPdf([{ ...sheetGraphic(SHEET, DOC, new Map()), texts: [text] }]), standardFontDataUrl: fonts });
  try {
    const { items } = await (await (await task.promise).getPage(1)).getTextContent();
    const item = items.find((i) => 'str' in i && i.str === text.text);
    if (!item || !('transform' in item)) throw new Error('the text is not in the PDF');
    const [a, b, , , e, f] = item.transform as number[];
    const size = Math.hypot(a, b);
    const at = (along: number) => ({ x: (e + (a / size) * along) * PT_MM, y: A3_H - (f + (b / size) * along) * PT_MM });
    return { start: at(0), middle: at(item.width / 2), end: at(item.width) };
  } finally {
    await task.destroy();
  }
}

const near = (got: { x: number; y: number }, want: { x: number; y: number }) => {
  expect(Math.abs(got.x - want.x)).toBeLessThan(0.1);
  expect(Math.abs(got.y - want.y)).toBeLessThan(0.1);
};

describe('a turned text in the PDF', () => {
  for (const angle of [0, 90, -90, 30, 180]) {
    const text = (align: SheetText['align']): SheetText => ({ at: { x: 200, y: 150 }, text: '12.345', size: 5, align, ...(angle ? { angle } : {}) });
    it(`at ${angle} degrees is centred on, ends at or starts at its anchor`, async () => {
      near((await placed(text('center'))).middle, { x: 200, y: 150 });
      near((await placed(text('right'))).end, { x: 200, y: 150 });
      near((await placed(text('left'))).start, { x: 200, y: 150 });
    });
  }
});
