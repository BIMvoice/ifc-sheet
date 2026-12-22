/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * jsPDF writes a bookmark or a title beyond U+00FF as UTF-16BE inside a literal string: a letter whose low byte is 0x0D
 * (č) puts a raw CR there, which a reader takes as 0x0A (ISO 32000-1, 7.3.4.2), so "část" is listed as "Ċást".
 */

import { describe, expect, it } from 'vitest';
import { exportPdf } from './export.js';
import type { SheetGraphic } from './sheet-graphic.js';

const sheet: SheetGraphic = {
  sheetId: 's', number: 'A-101', name: 'Půdorys část A', paper: { w: 420, h: 297 }, frame: [],
  fills: [], cut: [], lines: [], pens: [], symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [], viewports: [],
};

/** The literal text strings of `key` that begin with the UTF-16 byte order mark, each up to its closing parenthesis (an escaped byte is skipped). */
function utf16Literals(pdf: string, key: string): string[] {
  const out: string[] = [];
  const open = `/${key} (\u00fe\u00ff`;
  for (let from = pdf.indexOf(open); from >= 0; from = pdf.indexOf(open, from + 1)) {
    let i = from + open.length;
    while (i < pdf.length && pdf[i] !== ')') i += pdf[i] === '\\' ? 2 : 1;
    out.push(pdf.slice(from + open.length, i));
  }
  return out;
}

describe('the text strings of the engine\'s PDF (bookmarks, title)', () => {
  it('hold no raw line-end byte: a reader would read another letter', async () => {
    const pdf = Buffer.from(await exportPdf([sheet], { title: 'Dům část', created: new Date(Date.UTC(2026, 0, 1)), fileId: '0'.repeat(32) })).toString('latin1');
    const literals = utf16Literals(pdf, 'Title');
    const hex = pdf.match(/\/Title <FEFF[0-9A-Fa-f]*>/g) ?? [];
    // The bookmark and the document's title are both there, written one way or the other.
    expect(literals.length + hex.length).toBeGreaterThanOrEqual(2);
    for (const s of literals) expect(/[\r\n]/.test(s), 'a raw CR or LF inside a literal text string').toBe(false);
    const read = hex.map((h) => Buffer.from(h.slice('/Title <FEFF'.length, -1), 'hex').swap16().toString('utf16le'));
    expect(read.sort()).toEqual(['A-101 Půdorys část A', 'Dům část']);
  });
});
