/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The status printed on every sheet beside its title block: where it stands on each paper, that nothing is printed without one, and that the PDF's shapes, the DXF and the ISO 7200 cell say the same. */

import { describe, expect, it } from 'vitest';
import type { PaperSize, ProjectDocument, ProjectSheet, TitleBlockPosition } from './document.js';
import { dxfAudit } from './__fixtures__/dxf-audit.js';
import { dxfText } from './__fixtures__/dxf-text.js';
import { drawingAreaIn, frameRect, titleBlockRect, type Rect } from './sheet-frame.js';
import { sheetGraphic } from './sheet-graphic.js';
import { sheetNoteLines } from './sheet-notes.js';
import { readSheetStatus, SHEET_STATUS_MAX, sheetStatusLayout } from './sheet-status.js';
import { textWidthEm } from './text-width.js';
import { sheetLookup } from './title-block-print.js';
import { paperOf } from './viewport-fit.js';

const sheetOn = (paper: PaperSize, orientation: 'landscape' | 'portrait', titleBlock: TitleBlockPosition = 'bottom-right', margin = 10): ProjectSheet => ({
  id: 's1', number: 'A-101', name: 'Ground floor', createdAt: 0, paper, orientation, viewports: [],
  frame: { margins: { top: margin, right: margin, bottom: margin, left: margin }, titleBlock },
});
const docOf = (sheet: ProjectSheet, sheetStatus?: string): ProjectDocument => ({ name: 'House', models: [], views: [], sheets: [sheet], ...(sheetStatus ? { sheetStatus } : {}) });
const over = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
const within = (a: Rect, b: Rect): boolean => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const LONGEST = 'Preliminary issue, not for construction!';

describe('the status of the set on a sheet', () => {
  it('reads one line of text, and nothing from an empty value or no text', () => {
    expect(readSheetStatus('  For\n  tender ')).toBe('For tender');
    for (const none of ['', '   ', undefined, null, 3, {}]) expect(readSheetStatus(none)).toBeUndefined();
    expect([...readSheetStatus('ț'.repeat(200))!]).toHaveLength(SHEET_STATUS_MAX);
    expect([...LONGEST]).toHaveLength(SHEET_STATUS_MAX);
  });

  const papers: [PaperSize, 'landscape' | 'portrait'][] = [['A4', 'landscape'], ['A3', 'landscape'], ['A3', 'portrait'], ['A1', 'landscape'], ['A0', 'portrait']];
  for (const [paper, orientation] of papers) for (const status of ['As built', LONGEST]) {
    it(`"${status}" on ${paper} ${orientation} stands in a box inside the frame, off the drawings and the title block`, () => {
      const sheet = sheetOn(paper, orientation), size = paperOf(sheet);
      const { box, lines } = sheetStatusLayout(sheet, status)!;
      expect(within(box!, frameRect(size, sheet.frame!))).toBe(true);
      expect(over(box!, titleBlockRect(size, sheet.frame!))).toBe(false);
      expect(over(box!, drawingAreaIn(size, sheet.frame!))).toBe(false);
      expect(lines.map((l) => l.text).join(' ')).toBe(status);
      for (const l of lines) {
        expect(l.size).toBeGreaterThanOrEqual(2.5);
        expect(textWidthEm(l.text, true) * l.size).toBeLessThanOrEqual(box!.w);
        expect(l.at.y - l.size).toBeGreaterThanOrEqual(box!.y);
        expect(l.at.y).toBeLessThan(box!.y + box!.h);
      }
    });
  }

  it('stands above a title block that runs down the right edge, off the drawings', () => {
    const sheet = sheetOn('A2', 'landscape', 'right'), size = paperOf(sheet);
    const { box } = sheetStatusLayout(sheet, 'For construction')!;
    const block = titleBlockRect(size, sheet.frame!);
    expect(box!.y + box!.h).toBeLessThan(block.y);
    expect(over(box!, drawingAreaIn(size, sheet.frame!))).toBe(false);
    expect(within(box!, frameRect(size, sheet.frame!))).toBe(true);
  });

  it('stands in the top margin of a sheet with no free room beside its title block', () => {
    for (const sheet of [sheetOn('A4', 'portrait'), sheetOn('A4', 'landscape', 'right')]) {
      const { box, lines } = sheetStatusLayout(sheet, LONGEST)!;
      expect(box).toBeUndefined();
      const f = frameRect(paperOf(sheet), sheet.frame!);
      expect(lines).toHaveLength(1);
      expect(lines[0].at.y).toBeLessThan(f.y);
      expect(lines[0].at.y - lines[0].size).toBeGreaterThan(0);
      expect(lines[0].at.x + (textWidthEm(LONGEST, true) * lines[0].size) / 2).toBeLessThanOrEqual(f.x + f.w + 1e-6);
    }
  });

  it('a set without one draws the sheet it always drew, its notes included', () => {
    const sheet = { ...sheetOn('A3', 'landscape'), notes: ['A note.'] };
    const plain = sheetGraphic(sheet, docOf(sheet), new Map());
    const marked = sheetGraphic(sheet, docOf(sheet, 'For tender'), new Map());
    expect(plain.strokes).toBeUndefined();
    const note = sheetNoteLines(sheet)[0];
    expect(plain.texts.filter((t) => t.text === 'A note.')).toEqual([{ ...note, layer: 'VIEWPORT-LABELS' }]);
    expect(marked.texts.filter((t) => t.text !== 'For tender')).toEqual(plain.texts);
    expect(marked.texts.filter((t) => t.text === 'For tender')).toHaveLength(1);
    expect(marked.strokes).toHaveLength(1);
  });

  it('is in the sheet\'s DXF, which opens without repairs', () => {
    const sheet = sheetOn('A3', 'landscape');
    const dxf = dxfText(sheetGraphic(sheet, docOf(sheet, 'For tender'), new Map()));
    expect(dxf).toContain('For tender');
    expect(dxfAudit(dxf)).toEqual([]);
    expect(dxfText(sheetGraphic(sheet, docOf(sheet), new Map()))).not.toContain('For tender');
  });

  it('is what the ISO 7200 status cell says, unless one is typed there', () => {
    const sheet = sheetOn('A3', 'landscape');
    const cell = (doc: ProjectDocument) => sheetLookup(sheet, doc, '1:100')('DocumentStatus');
    expect(cell(docOf(sheet))).toBe('In preparation');
    expect(cell(docOf(sheet, 'For tender'))).toBe('For tender');
    expect(cell({ ...docOf(sheet, 'For tender'), titleBlock: { documentStatus: 'Draft 3' } })).toBe('Draft 3');
  });
});
