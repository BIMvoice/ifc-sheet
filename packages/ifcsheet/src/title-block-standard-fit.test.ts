/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A long value in a cell of the built-in title block (the sheet name over the sheet number, a long project name, a long number) stays in
 * its cell: wrapped to a second line when the cell has the height, else cut with an ellipsis, never wider than the cell. The app's
 * layout is this one (`standardTitleBlock`), fitted by the same `fitCell`, so measuring it here measures both.
 */

import { describe, expect, it } from 'vitest';
import { jobParamsOf, standardTitleBlock } from './title-block-standard.js';
import { fitCell, type TemplateText } from './title-block-template.js';
import { textWidthEm } from './text-width.js';
import { TITLE_BLOCK_MM } from './sheet-frame.js';

const LONG = 'A very long value that does not fit the cell of the title block at all, however it is set, and then some more words';
const BLOCK = standardTitleBlock();
const values = BLOCK.items.filter((i): i is TemplateText => i.kind === 'text' && !i.muted);

describe('the built-in title block, long values', () => {
  it('has a value in every cell: project, address, client, organisation, title, drawn, checked, date, revision, number, scale', () => {
    expect(values.map((v) => v.text)).toEqual(['{Project}', '{Address}', '{Client}', '{Organisation}', '{SheetName}', '{DrawnBy}', '{CheckedBy}', '{Date}', '{Revision}', '{SheetNumber}', '{Scale}']);
  });

  it('gives the phase and the project number a cell in the title row when they hold a value, and is as it was without one', () => {
    expect(standardTitleBlock(undefined, undefined, { job: jobParamsOf({}, { titleBlock: { client: 'A' } }, () => 'from the model') })).toEqual(BLOCK);
    const both = standardTitleBlock(undefined, undefined, { job: jobParamsOf({ titleBlock: { phase: 'DE' } }, { titleBlock: { projectNumber: '2027-014' } }, (name) => ({ ProjectPhase: 'DE', ProjectNumber: '2027-014' })[name]) }).items.filter((i): i is TemplateText => i.kind === 'text');
    const row = ['{SheetName}', '{ProjectPhase}', '{ProjectNumber}'].map((text) => both.find((i) => i.text === text)!);
    expect(new Set(row.map((i) => i.y)).size).toBe(1);
    for (const [i, cell] of row.entries()) expect(cell.x + cell.fit!).toBeLessThanOrEqual((row[i + 1]?.x ?? 130) - 2);
    for (const cell of row.slice(1)) expect(fitCell(cell, '2027-014').lines.map((l) => l.text)).toEqual(['2027-014']);
    expect(both.filter((i) => i.muted).map((i) => i.text)).toEqual(expect.arrayContaining(['Phase', 'Project no.']));
  });

  for (const item of values) {
    it(`keeps a long ${item.text} inside its cell (title overflow)`, () => {
      const fitted = fitCell(item, LONG);
      // Every printed line is no wider than the cell's width given to the fit, so it ends before the cell's right edge.
      expect(item.fit, 'the cell gives its width to the fit').toBeGreaterThan(0);
      for (const line of fitted.lines) expect(textWidthEm(line.text, item.bold) * fitted.size).toBeLessThanOrEqual((item.fit as number) + 1e-6);
      expect(item.x + (item.fit as number)).toBeLessThanOrEqual(TITLE_BLOCK_MM.w);
      // And the first line stays under the caption.
      if (item.top !== undefined) expect(item.y + fitted.lines[0].dy - fitted.size * 0.72).toBeGreaterThanOrEqual(item.top - 1e-6);
    });
  }

  it('prints the sheet name that ran into the number on one line at a smaller height, in the cell', () => {
    const title = values.find((v) => v.text === '{SheetName}') as TemplateText;
    const fitted = fitCell(title, 'Ground floor plan with a very long sheet name for the whole electrical installation');
    expect(textWidthEm(fitted.lines[0].text) * fitted.size).toBeLessThanOrEqual(126 + 1e-6);
    expect(fitted.fits).toBe(true);
  });

  it('prints a value that fits as it did: one line at the cell\'s own height', () => {
    for (const item of values) expect(fitCell(item, 'A-101')).toEqual({ size: item.size, lines: [{ text: 'A-101', dy: 0 }], fits: true });
  });
});
