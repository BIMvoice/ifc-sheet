/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DXF audit, title block: a sheet's title block was loose lines and texts, so a CAD user changing the sheet number or the date edited
 * plain text and could not tell a field from a caption. It is now one block, TITLEBLOCK, at the sheet's origin; each field's value is an
 * attribute (ATTDEF in the block, ATTRIB on its INSERT) tagged by the field it shows, and the captions are plain text in the block.
 */

import { describe, expect, it } from 'vitest';
import type { ProjectDocument, ProjectSheet } from './document.js';
import { dxfAudit } from './__fixtures__/dxf-audit.js';
import { dxfText } from './__fixtures__/dxf-text.js';
import { sheetGraphic } from './sheet-graphic.js';
import { titleBlockField } from './title-block-print.js';

const sheet: ProjectSheet = { id: 's1', number: 'A-101', name: 'Ground floor plan', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [] };
const doc: ProjectDocument = { name: 'House', models: [], sheets: [sheet], views: [], titleBlock: { project: 'Demo house', date: '2026-12-21' } };

interface Rec { type: string; section: string; codes: [string, string][] }

/** The file's records, each with its section (the title block's are in BLOCKS, its INSERT and values in ENTITIES). */
function recordsOf(dxf: string): Rec[] {
  const l = dxf.split(/\r?\n/);
  const out: Rec[] = [];
  let section = '';
  for (let i = 0; i + 1 < l.length; i += 2) {
    if (l[i].trim() === '0') out.push({ type: l[i + 1].trim(), section, codes: [] });
    else {
      const last = out[out.length - 1];
      if (last?.type === 'SECTION' && l[i].trim() === '2') section = l[i + 1].trim();
      last?.codes.push([l[i].trim(), l[i + 1]]);
    }
  }
  return out;
}
const code = (r: Rec, c: string) => r.codes.find(([k]) => k === c)?.[1];

describe('a sheet\'s title block in its DXF', () => {
  const graphic = sheetGraphic(sheet, doc, new Map());
  const dxf = dxfText(graphic);
  const recs = recordsOf(dxf);
  const inBlock = (() => {
    const begin = recs.findIndex((r) => r.type === 'BLOCK' && code(r, '2') === 'TITLEBLOCK');
    const end = recs.findIndex((r, i) => i > begin && r.type === 'ENDBLK');
    return begin < 0 ? [] : recs.slice(begin + 1, end);
  })();

  it('is one block with one INSERT, nothing of it loose', () => {
    const inserts = recs.filter((r) => r.section === 'ENTITIES' && r.type === 'INSERT' && code(r, '2') === 'TITLEBLOCK');
    expect(inserts).toHaveLength(1);
    expect(code(inserts[0], '66')).toBe('1');
    expect([code(inserts[0], '10'), code(inserts[0], '20')]).toEqual(['0', '0']);
    expect(recs.filter((r) => r.section === 'ENTITIES' && r.type !== 'INSERT' && r.type !== 'ATTRIB' && r.type !== 'SEQEND' && code(r, '8') === 'TITLEBLOCK')).toEqual([]);
    expect(inBlock.filter((r) => r.type === 'LINE' || r.type === 'LWPOLYLINE').length).toBeGreaterThan(3);
    // Flag 2: the block defines attributes.
    expect(Number(code(recs.find((r) => r.type === 'BLOCK' && code(r, '2') === 'TITLEBLOCK')!, '70')) & 2).toBe(2);
  });

  it('carries the sheet number, title, scale and date as fields a CAD user edits, their tags the fields they show', () => {
    const values = Object.fromEntries(recs.filter((r) => r.type === 'ATTRIB').map((r) => [code(r, '2'), code(r, '1')]));
    expect(values).toMatchObject({ SHEETNUMBER: 'A-101', SHEETNAME: 'Ground floor plan', PROJECT: 'Demo house', DATE: '2026-12-21' });
    expect(Object.keys(values)).toContain('SCALE');
    // Each value's definition is in the block, at the same place.
    const defs = inBlock.filter((r) => r.type === 'ATTDEF');
    expect(defs.map((r) => code(r, '2')).sort()).toEqual(Object.keys(values).sort());
    for (const def of defs) {
      const value = recs.find((r) => r.type === 'ATTRIB' && code(r, '2') === code(def, '2'))!;
      expect([code(value, '10'), code(value, '20')]).toEqual([code(def, '10'), code(def, '20')]);
    }
    // A caption stays plain text in the block.
    expect(inBlock.filter((r) => r.type === 'TEXT').length).toBeGreaterThan(3);
  });

  it('opens without repairs', () => {
    expect(dxfAudit(dxf)).toEqual([]);
  });

  it('tags a cell by the fields it reads, and a caption or fixed words not at all', () => {
    expect(titleBlockField('{SheetNumber}', false)).toBe('SheetNumber');
    expect(titleBlockField('{Scale} / {Date}', false)).toBe('Scale_Date');
    expect(titleBlockField('{SheetNumber}', true)).toBeUndefined();
    expect(titleBlockField('Drawn by', false)).toBeUndefined();
  });
});
