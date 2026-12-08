/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ISO 7200:2004 title block, without a model: the layout (180 mm wide, every mandatory field placed, the captions of
 * the three languages), what its computed fields say, and what the check reports (ISO 7200:2004, field tables 1 to 3).
 */

import { describe, expect, it } from 'vitest';
import type { ProjectDocument, ProjectSheet, ProjectView } from './document.js';
import { TITLE_BLOCK_MM } from './sheet-frame.js';
import { printTitleBlock, titleBlockMisfits } from './title-block-print.js';
import { ISO7200_CAPTIONS_DE, ISO7200_CAPTIONS_EN, ISO7200_CAPTIONS_RO, isIso7200, iso7200CaptionsFor, iso7200TitleBlock } from './title-block-iso7200.js';
import { ISO7200_FIELDS } from './title-block-iso7200-check.js';
import { documentTypeOf, iso7200Values } from './title-block-iso7200-values.js';
import { paramLookup, fieldBuiltins } from './title-block-params.js';
import { standardTitleBlock } from './title-block-standard.js';
import type { TemplateText } from './title-block-template.js';

const layout = iso7200TitleBlock();
const texts = layout.items.filter((i): i is TemplateText => i.kind === 'text');
const placed = (): string[] => texts.filter((t) => !t.muted).map((t) => t.text.replace(/[{}]/g, ''));

/** The mandatory data fields of the standard's tables 1 to 3 (M), by the parameter that prints each. */
const MANDATORY = ['Organisation', 'DocumentNumber', 'Date', 'SheetNumber', 'SheetName', 'ApprovedBy', 'DrawnBy', 'DocumentType'];

describe('the ISO 7200 layout (field tables 1 to 3, clause 6)', () => {
  it('is 180 mm wide: the outer rectangle and nothing beyond it', () => {
    const outer = layout.items.find((i) => i.kind === 'rect');
    expect(outer).toMatchObject({ x: 0, y: 0, w: 180, h: 50 });
    expect(TITLE_BLOCK_MM.w).toBe(180);
    for (const i of layout.items) {
      if (i.kind === 'line') for (const v of [i.x1, i.x2]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(180); }
      if (i.kind === 'text') expect(i.x + (i.fit ?? 0)).toBeLessThanOrEqual(180);
    }
  });

  it('prints every mandatory field, and every optional one of the standard', () => {
    for (const param of MANDATORY) expect(placed(), param).toContain(param);
    for (const f of ISO7200_FIELDS) expect(placed(), f.param).toContain(f.param);
  });

  it('has a caption over each value, from the layout\'s own 17 captions, the same count in every language', () => {
    expect(texts.filter((t) => t.muted)).toHaveLength(17);
    expect(Object.keys(ISO7200_CAPTIONS_EN)).toHaveLength(17);
    expect(Object.keys(ISO7200_CAPTIONS_RO)).toEqual(Object.keys(ISO7200_CAPTIONS_EN));
    expect(Object.keys(ISO7200_CAPTIONS_DE)).toEqual(Object.keys(ISO7200_CAPTIONS_EN));
  });

  it('words the captions in Romanian and in German as the user gave them', () => {
    expect(Object.values(ISO7200_CAPTIONS_RO)).toEqual([
      'Proprietar', 'Nr. de identificare', 'Index revizie', 'Data emiterii', 'Foaia', 'Nr. de foi', 'Limba', 'Titlu', 'Titlu suplimentar', 'Compartiment responsabil',
      'Referent tehnic', 'Aprobat', 'Întocmit', 'Tip document', 'Clasificare / cuvinte cheie', 'Stare document', 'Format',
    ]);
    expect(Object.values(ISO7200_CAPTIONS_DE)).toEqual([
      'Rechtlicher Eigentümer', 'Sachnummer / Identnummer', 'Änderungsindex', 'Ausgabedatum', 'Blatt', 'Anzahl Blätter', 'Sprache', 'Titel', 'Zusätzlicher Titel', 'Verantwortliche Abteilung',
      'Technische Referenz', 'Genehmigt von', 'Erstellt durch', 'Dokumentart', 'Klassifikation/Schlüsselwörter', 'Dokumentenstatus', 'Format',
    ]);
    const captions = (language: string) => iso7200TitleBlock(iso7200CaptionsFor(language)).items.flatMap((i) => (i.kind === 'text' && i.muted ? [i.text] : []));
    expect(captions('ro')).toContain('Compartiment responsabil');
    expect(captions('de')).toContain('Genehmigt von');
    expect(captions('en')).toContain('Approved by');
    expect(captions('fr')).toContain('Approved by');
  });

  it('is told from any other layout, edited or not', () => {
    expect(isIso7200(layout)).toBe(true);
    expect(isIso7200({ items: layout.items.filter((i) => i.kind !== 'logo') })).toBe(true);
    expect(isIso7200(standardTitleBlock())).toBe(false);
    expect(isIso7200(undefined)).toBe(false);
  });
});

const sheet = (id: string, number: string, name: string, extra: Partial<ProjectSheet> = {}): ProjectSheet => ({ id, number, name, createdAt: 1, ...extra });
const view = (id: string, kind: ProjectView['kind']): Pick<ProjectView, 'id' | 'kind'> => ({ id, kind });
const FIELDS = { organisation: 'Studio Alfa', drawnBy: 'Ana Popescu', approvedBy: 'Ion Ionescu', date: '2026-12-08', projectNumber: 'P-24' };

describe('what the ISO 7200 layout computes', () => {
  const values = (s: ProjectSheet, fields: Record<string, string> = FIELDS, o: Partial<Parameters<typeof iso7200Values>[0]> = {}) =>
    iso7200Values({ sheet: s, fields, sheetCount: 12, views: [view('v1', 'plan'), view('v2', 'section')], ...o });

  it('the number of sheets, the language code and the paper size', () => {
    expect(values(sheet('a', 'A-101', 'Plan', { paper: 'A2' }), FIELDS, { language: 'ro' })).toMatchObject({ SheetCount: '12', Language: 'ro', PaperSize: 'A2' });
    expect(values(sheet('a', 'A-101', 'Plan'))).toMatchObject({ Language: 'en', PaperSize: 'A1' });
    expect(values(sheet('a', 'A-101', 'Plan', { paper: { kind: 'elongated', base: 'A3', factor: 3 } }), FIELDS, { language: 'de' })).toMatchObject({ Language: 'de', PaperSize: 'A3×3' });
  });

  it('the identification number is the typed one, else the project number and the sheet number', () => {
    expect(values(sheet('a', 'A-101', 'Plan')).DocumentNumber).toBe('P-24-A-101');
    expect(values(sheet('a', 'A-101', 'Plan'), { ...FIELDS, documentNumber: 'DOC-0042' }).DocumentNumber).toBe('DOC-0042');
    expect(values(sheet('a', 'A-101', 'Plan'), { organisation: 'Studio Alfa' }).DocumentNumber).toBe('A-101');
  });

  it('the document type follows the kind of the views the sheet places, in the language, unless typed', () => {
    const on = (...ids: string[]) => sheet('s', 'A-1', 'x', { viewports: ids.map((viewId, i) => ({ id: `p${i}`, viewId, x: 0, y: 0, scale: 50, width: 0, height: 0, center: null })) });
    const views = [view('v1', 'plan'), view('v2', 'section'), view('v3', 'elevation')];
    expect(documentTypeOf(on('v1'), views)).toBe('Floor plan');
    expect(documentTypeOf(on('v3'), views, 'ro')).toBe('Fațadă');
    expect(documentTypeOf(on('v2'), views, 'de')).toBe('Schnitt');
    expect(documentTypeOf(on('v1', 'v2'), views)).toBe('Sheet');
    expect(documentTypeOf(on('table'), views)).toBe('Schedule');
    expect(documentTypeOf(on(), views)).toBe('Sheet');
    expect(values(on('v1'), { ...FIELDS, documentType: 'Layout plan' }).DocumentType).toBe('Layout plan');
  });

  it('the status is Released on an issued sheet and In preparation otherwise, in the language, unless typed', () => {
    expect(values(sheet('a', 'A-101', 'Plan')).DocumentStatus).toBe('In preparation');
    expect(values(sheet('a', 'A-101', 'Plan'), FIELDS, { issued: true }).DocumentStatus).toBe('Released');
    expect(values(sheet('a', 'A-101', 'Plan'), FIELDS, { issued: true, language: 'de' }).DocumentStatus).toBe('Freigegeben');
    expect(values(sheet('a', 'A-101', 'Plan'), { ...FIELDS, documentStatus: 'Withdrawn' }, { issued: true }).DocumentStatus).toBe('Withdrawn');
  });
});

describe('what the ISO 7200 check says (field tables 1 to 3)', () => {
  const lookupOf = (s: ProjectSheet, fields: Record<string, string>): ((name: string) => string | undefined) => {
    const doc = { sheets: [s], views: [] } as unknown as ProjectDocument;
    return paramLookup(s, undefined, { ...fieldBuiltins({ project: 'Casa', ...fields }), ...iso7200Values({ sheet: s, fields, sheetCount: doc.sheets.length, views: doc.views }), SheetNumber: s.number, SheetName: s.name, Revision: '' });
  };
  const check = (fields: Record<string, string>, name = 'Ground floor plan', template = layout) => titleBlockMisfits(template, [{ sheet: 'A-101 Plan', lookup: lookupOf(sheet('a', 'A-101', name), fields) }]);

  it('is silent when every mandatory field has a value', () => {
    expect(check(FIELDS)).toEqual([]);
  });

  it('names the empty approval person and the sheet, in the layout\'s own caption', () => {
    const { approvedBy: _gone, ...without } = FIELDS;
    expect(check(without)).toEqual([{ sheet: 'A-101 Plan', field: 'Approved by', kind: 'missing' }]);
    const ro = iso7200TitleBlock(iso7200CaptionsFor('ro'));
    expect(check(without, 'Plan', ro)).toEqual([{ sheet: 'A-101 Plan', field: 'Aprobat', kind: 'missing' }]);
  });

  it('names each empty mandatory field of the creator, the owner and the date as well', () => {
    expect(check({}).map((m) => [m.field, m.kind])).toEqual([['Legal owner', 'missing'], ['Date of issue', 'missing'], ['Approved by', 'missing'], ['Created by', 'missing']]);
  });

  it('is only a warning for a value longer than the standard recommends', () => {
    expect(check({ ...FIELDS, approvedBy: 'Ion Ionescu-Popescu Junior' })).toEqual([{ sheet: 'A-101 Plan', field: 'Approved by', kind: 'long', chars: 26, max: 20 }]);
    expect(check(FIELDS, 'A very long title of a sheet that goes beyond thirty characters')).toEqual([{ sheet: 'A-101 Plan', field: 'Title', kind: 'long', chars: 63, max: 30 }]);
  });

  it('does not judge a sheet number that is the set\'s own (A-101 is longer than 4 characters)', () => {
    expect(check(FIELDS).some((m) => m.field === 'Sheet')).toBe(false);
  });

  it('checks no other layout', () => {
    expect(check({}, 'Plan', standardTitleBlock())).toEqual([]);
  });

  it('prints through printTitleBlock at the block\'s own 180 mm: every text starts inside the box', () => {
    const lookup = lookupOf(sheet('a', 'A-101', 'Plan'), FIELDS);
    const printed = printTitleBlock(layout, lookup, { x: 100, y: 200, w: 180, h: 50 }, false);
    for (const t of printed.texts) { expect(t.at.x).toBeGreaterThanOrEqual(100); expect(t.at.x).toBeLessThanOrEqual(280); }
    expect(printed.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Studio Alfa', 'P-24-A-101', 'Ana Popescu', 'Ion Ionescu', 'A1', 'en', '1']));
  });
});
