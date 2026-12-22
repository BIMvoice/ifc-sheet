/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `SOURCE_DATE_EPOCH` gives `ifcsheet build` the creation date and the file identifier of its PDF, so two runs write
 * the same file: read here, and written by the real `exportPdf` on a sheet of one line.
 */

import { describe, expect, it } from 'vitest';
import { LAST_SOURCE_DATE_EPOCH, pdfStampsOf, sourceDateEpoch } from './cli-pdf-stamps.js';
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
    // Milliseconds (`Date.now()`, `date +%s%3N`) are the common mistake; past 2037 jsPDF takes no date as text.
    for (const epoch of [undefined, '', 'yesterday', '-5', '1.5', '1e9', '0x10', '1792454400000', String(LAST_SOURCE_DATE_EPOCH + 1)]) expect(pdfStampsOf('House', epoch)).toBeUndefined();
    expect(pdfStampsOf('House', String(LAST_SOURCE_DATE_EPOCH))?.created.toISOString()).toBe('2037-12-31T23:59:59.000Z');
    expect(pdfStampsOf('House', '0')?.created.getTime()).toBe(0);
  });

  it('warn once about a value that is set and cannot be used, and say nothing when it is unset or good', () => {
    const warned = (text: string | undefined): string[] => { const lines: string[] = []; sourceDateEpoch(text, (line) => lines.push(line)); return lines; };
    for (const epoch of ['yesterday', '-5', '1.5', '1792454400000', String(LAST_SOURCE_DATE_EPOCH + 1)]) {
      const lines = warned(epoch);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/^ifcsheet: SOURCE_DATE_EPOCH .* ignored.*\n$/);
    }
    for (const epoch of [undefined, '', '  ', '0', '1792454400', ' 1792454400 ']) expect(warned(epoch)).toEqual([]);
    expect(sourceDateEpoch('1792454400')).toBe(1792454400);
  });

  it('state the creation date in UTC, the same text in any time zone', async () => {
    // Before, jsPDF wrote the date in the machine's local time and offset: one SOURCE_DATE_EPOCH, another file per time zone.
    const stamps = pdfStampsOf('House', '1792454400');
    const zone = process.env.TZ;
    const made: Uint8Array[] = [];
    try {
      for (const tz of ['Pacific/Kiritimati', 'America/Los_Angeles']) {
        process.env.TZ = tz;
        made.push(await exportPdf([SHEET], { title: 'House', ...stamps }));
      }
    } finally {
      if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
    }
    for (const pdf of made) expect(text(pdf)).toContain("/CreationDate (D:20261020000000+00'00')");
    expect(Buffer.compare(Buffer.from(made[0]), Buffer.from(made[1]))).toBe(0);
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
