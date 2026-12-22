/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `SOURCE_DATE_EPOCH` gives `ifcsheet build` the creation date and the file identifier of its PDF, so two runs write
 * the same file: read here, and written by the real `exportPdf` on a sheet of one line.
 */

import { describe, expect, it } from 'vitest';
import { pdfStampsOf } from './cli-pdf-stamps.js';
import { exportPdf } from './export.js';
import type { SheetGraphic } from './sheet-graphic.js';

const SHEET: SheetGraphic = {
  sheetId: 's1', number: 'A-101', name: 'Plan', paper: { w: 420, h: 297 }, frame: [[{ x: 10, y: 10 }, { x: 410, y: 10 }, { x: 410, y: 287 }, { x: 10, y: 287 }, { x: 10, y: 10 }]],
  fills: [], cut: [], lines: [], pens: [{ key: 'cut', layer: 'CUT', stroke: '#000000', width: 0.5, fill: null, dash: [1.5, 1], runs: [[{ x: 20, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 80 }]], regions: [] }],
  symbols: { strokes: [], solids: [] }, marks: [], texts: [{ text: 'Plan', at: { x: 30, y: 30 }, size: 3.5 }], images: [], underlays: [], viewports: [],
} as unknown as SheetGraphic;

const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');

describe('the stamps of a PDF built with SOURCE_DATE_EPOCH', () => {
  it('are the time it names and an identifier made from it and the title', () => {
    const stamps = pdfStampsOf('House', '1792454400');
    expect(stamps?.created.getTime()).toBe(1792454400000);
    expect(stamps?.fileId).toMatch(/^[0-9a-f]{32}$/);
    expect(pdfStampsOf('House', ' 1792454400 ')).toEqual(stamps);
    expect(pdfStampsOf('Another house', '1792454400')?.fileId).not.toBe(stamps?.fileId);
    expect(pdfStampsOf('House', '1792454401')?.fileId).not.toBe(stamps?.fileId);
  });

  it('are none without the variable, or when it is not a number of seconds', () => {
    for (const epoch of [undefined, '', 'yesterday', '-5', '1.5']) expect(pdfStampsOf('House', epoch)).toBeUndefined();
  });

  it('make two PDFs of one sheet the same byte for byte; left out, the two differ by their identifier', async () => {
    const stamps = pdfStampsOf('House', '1792454400');
    const [a, b] = [await exportPdf([SHEET], { title: 'House', ...stamps }), await exportPdf([SHEET], { title: 'House', ...stamps })];
    expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).toBe(0);
    expect(text(a)).toContain(`/ID [ <${stamps!.fileId.toUpperCase()}> <${stamps!.fileId.toUpperCase()}> ]`);
    const [c, d] = [await exportPdf([SHEET], { title: 'House' }), await exportPdf([SHEET], { title: 'House' })];
    const id = (bytes: Uint8Array) => /\/ID \[ <([0-9A-F]{32})>/.exec(text(bytes))?.[1];
    expect(id(c)).not.toBe(id(d));
    const unstamped = (bytes: Uint8Array) => text(bytes).replace(/\/ID \[ <[0-9A-F]{32}> <[0-9A-F]{32}> \]/, '/ID [ <> <> ]').replace(/\/CreationDate \(D:[^)]*\)/, '/CreationDate ()');
    expect(unstamped(c) === unstamped(a)).toBe(true);
  });

  it('refuses an identifier jsPDF would replace with a random one', async () => {
    await expect(exportPdf([SHEET], { fileId: '123' })).rejects.toThrow(/32 hexadecimal digits/);
  });
});
