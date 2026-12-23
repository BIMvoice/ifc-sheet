/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A custom paper may be up to 10 000 mm a side (`CUSTOM_MM.max`), and jsPDF cuts a page to 14 400 units (5080 mm) with a
 * console warning only: the title block at the right end was off the page. Such a page states a larger `/UserUnit`.
 */

import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { exportPdf } from './export.js';
import type { SheetGraphic } from './sheet-graphic.js';

const W = 6000;
const H = 900;
const sheet: SheetGraphic = {
  sheetId: 's', number: 'A-101', name: 'Long section', paper: { w: W, h: H },
  frame: [[{ x: 10, y: 10 }, { x: W - 10, y: 10 }, { x: W - 10, y: H - 10 }, { x: 10, y: H - 10 }, { x: 10, y: 10 }]],
  fills: [], cut: [], lines: [], pens: [], symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [], viewports: [],
};

describe('a PDF page for a paper longer than 5080 mm', () => {
  it('is the paper\'s size', async () => {
    const pdf = Buffer.from(await exportPdf([sheet], { created: new Date(Date.UTC(2026, 0, 1)), fileId: '0'.repeat(32) })).toString('latin1');
    const box = /\/MediaBox \[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf);
    expect(box).not.toBeNull();
    const unit = Number(/\/UserUnit\s+([\d.]+)/.exec(pdf)?.[1] ?? 1);
    const mm = (points: string): number => (Number.parseFloat(points) * unit * 25.4) / 72;
    expect(mm(box![3])).toBeCloseTo(W, 0);
    expect(mm(box![4])).toBeCloseTo(H, 0);
    // UserUnit is PDF 1.6, and what is drawn is brought to the same units as the page.
    expect(pdf.startsWith('%PDF-1.6')).toBe(true);
    const streams = [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => {
      try {
        return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
      } catch {
        return ''; // Not a flate stream: not the page's content.
      }
    });
    expect(streams.some((s) => s.includes(`${1 / unit} 0 0 ${1 / unit} 0 0 cm`))).toBe(true);
  });
});
