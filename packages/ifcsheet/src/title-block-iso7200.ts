/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ISO 7200:2004 title block ("Technical product documentation: Data fields in title blocks and document
 * headers", identical to SR EN ISO 7200:2004 and DIN EN ISO 7200), as a layout in the block's 180 x 50 mm
 * (`TITLE_BLOCK_MM`): the width the standard gives (180 mm: 20 mm left margin and 10 mm right margin on A4, the same
 * block on every paper size, bottom right per ISO 5457), so it sits in the frame at every paper size and in both
 * positions like the other layouts.
 *
 * The standard names the data fields (its tables 1 to 3) and says where the block goes (clause 6); its Figures 1 and 2
 * are examples only. The ARRANGEMENT of the cells below is ours, not the standard's figure: the identifying data in one
 * zone at the right (identification number, revision index, date of issue, sheet and number of sheets, language, paper
 * size), the owner and the title large at the left, then the descriptive and administrative data. Letter heights and
 * pens are the graphic standard's, and each cell is a caption over its value, as in the other layouts.
 *
 * What each field reads is `title-block-iso7200-values.ts`; what the check says about them is
 * `title-block-iso7200-check.ts`.
 */

import { TITLE_BLOCK_MM } from './sheet-frame.js';
import { DEFAULT_TITLE_BLOCK_METRICS, type TitleBlockMetrics } from './title-block-standard.js';
import { MAX_CELL_LINES, type TemplateItem, type TitleBlockTemplate } from './title-block-template.js';

/** The captions' keys in the app's catalogue, and their English. */
export const ISO7200_CAPTIONS_EN = {
  'tb7200.owner': 'Legal owner',
  'tb7200.number': 'Identification number',
  'tb7200.revision': 'Revision index',
  'tb7200.date': 'Date of issue',
  'tb7200.sheet': 'Sheet',
  'tb7200.sheets': 'Number of sheets',
  'tb7200.language': 'Language',
  'tb7200.title': 'Title',
  'tb7200.supplementary': 'Supplementary title',
  'tb7200.department': 'Responsible department',
  'tb7200.reference': 'Technical reference',
  'tb7200.approved': 'Approved by',
  'tb7200.creator': 'Created by',
  'tb7200.type': 'Document type',
  'tb7200.keywords': 'Classification / key words',
  'tb7200.status': 'Document status',
  'tb7200.paper': 'Paper size',
} as const;
export type Iso7200Caption = keyof typeof ISO7200_CAPTIONS_EN;

/** The same captions in Romanian (the words of the Romanian user who asked for the layout). */
export const ISO7200_CAPTIONS_RO: Record<Iso7200Caption, string> = {
  'tb7200.owner': 'Proprietar',
  'tb7200.number': 'Nr. de identificare',
  'tb7200.revision': 'Index revizie',
  'tb7200.date': 'Data emiterii',
  'tb7200.sheet': 'Foaia',
  'tb7200.sheets': 'Nr. de foi',
  'tb7200.language': 'Limba',
  'tb7200.title': 'Titlu',
  'tb7200.supplementary': 'Titlu suplimentar',
  'tb7200.department': 'Compartiment responsabil',
  'tb7200.reference': 'Referent tehnic',
  'tb7200.approved': 'Aprobat',
  'tb7200.creator': 'Întocmit',
  'tb7200.type': 'Tip document',
  'tb7200.keywords': 'Clasificare / cuvinte cheie',
  'tb7200.status': 'Stare document',
  'tb7200.paper': 'Format',
};

/** The same captions in German, as DIN EN ISO 7200 words them. */
export const ISO7200_CAPTIONS_DE: Record<Iso7200Caption, string> = {
  'tb7200.owner': 'Rechtlicher Eigentümer',
  'tb7200.number': 'Sachnummer / Identnummer',
  'tb7200.revision': 'Änderungsindex',
  'tb7200.date': 'Ausgabedatum',
  'tb7200.sheet': 'Blatt',
  'tb7200.sheets': 'Anzahl Blätter',
  'tb7200.language': 'Sprache',
  'tb7200.title': 'Titel',
  'tb7200.supplementary': 'Zusätzlicher Titel',
  'tb7200.department': 'Verantwortliche Abteilung',
  'tb7200.reference': 'Technische Referenz',
  'tb7200.approved': 'Genehmigt von',
  'tb7200.creator': 'Erstellt durch',
  'tb7200.type': 'Dokumentart',
  'tb7200.keywords': 'Klassifikation/Schlüsselwörter',
  'tb7200.status': 'Dokumentenstatus',
  'tb7200.paper': 'Format',
};

/** The layout's captions in `language` (`ro`, `de`, else English). */
export function iso7200CaptionsFor(language: string | undefined): (key: Iso7200Caption) => string {
  const words = language === 'ro' ? ISO7200_CAPTIONS_RO : language === 'de' ? ISO7200_CAPTIONS_DE : ISO7200_CAPTIONS_EN;
  return (key) => words[key];
}

/** Every item of this layout has an id that starts with this; an edited layout that still has them is read as the ISO 7200 one (`isIso7200`). */
export const ISO7200_ID_PREFIX = 'iso7200-';

/** Whether the layout is the ISO 7200 one, edited or not: the check of the standard's mandatory fields applies to it. */
export function isIso7200(template: TitleBlockTemplate | undefined): boolean {
  return template?.items.some((i) => i.id.startsWith(ISO7200_ID_PREFIX)) ?? false;
}

/** The identifying zone's left edge: the owner, the title and the descriptive data are at its left. */
const ZONE_X = 112;
/** Under the caption of a cell, mm from the cell's top: the value's letters reach no higher, so a wrapped value does not touch it. */
const CAPTION_BOTTOM = 3.4;
/** The logo's width and the gap round it, mm, at the right end of the owner's cell. */
const LOGO_W = 22;

/** A cell: where it is (mm from the block's top-left), its caption, the value (`{Param}`) and how the value is set. */
interface Cell {
  caption: Iso7200Caption;
  param: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The value in the graphic standard's `scale` letter height instead of its `value` height. */
  large?: boolean;
  bold?: boolean;
}

/**
 * The cells. Left zone, top to bottom: owner, title, supplementary title, then document type / status / key words, then
 * creator / approval / department / technical reference. Right zone: identification number; revision, date, language;
 * sheet, number of sheets, paper size.
 */
function cells(): Cell[] {
  const { w, h } = TITLE_BLOCK_MM;
  const third = h / 3;
  const a = 10; const b = 23; const c = 32; const d = 41;
  const zone = w - ZONE_X;
  return [
    { caption: 'tb7200.owner', param: 'Organisation', x: 0, y: 0, w: ZONE_X, h: a, bold: true },
    { caption: 'tb7200.title', param: 'SheetName', x: 0, y: a, w: ZONE_X, h: b - a, large: true, bold: true },
    { caption: 'tb7200.supplementary', param: 'SupplementaryTitle', x: 0, y: b, w: ZONE_X, h: c - b },
    { caption: 'tb7200.type', param: 'DocumentType', x: 0, y: c, w: 38, h: d - c },
    { caption: 'tb7200.status', param: 'DocumentStatus', x: 38, y: c, w: 34, h: d - c },
    { caption: 'tb7200.keywords', param: 'Keywords', x: 72, y: c, w: ZONE_X - 72, h: d - c },
    { caption: 'tb7200.creator', param: 'DrawnBy', x: 0, y: d, w: 26, h: h - d },
    { caption: 'tb7200.approved', param: 'ApprovedBy', x: 26, y: d, w: 26, h: h - d },
    { caption: 'tb7200.department', param: 'ResponsibleDepartment', x: 52, y: d, w: 32, h: h - d },
    { caption: 'tb7200.reference', param: 'TechnicalReference', x: 84, y: d, w: ZONE_X - 84, h: h - d },
    { caption: 'tb7200.number', param: 'DocumentNumber', x: ZONE_X, y: 0, w: zone, h: third, large: true, bold: true },
    { caption: 'tb7200.revision', param: 'Revision', x: ZONE_X, y: third, w: 22, h: third },
    { caption: 'tb7200.date', param: 'Date', x: ZONE_X + 22, y: third, w: 30, h: third },
    { caption: 'tb7200.language', param: 'Language', x: ZONE_X + 52, y: third, w: zone - 52, h: third },
    { caption: 'tb7200.sheet', param: 'SheetNumber', x: ZONE_X, y: third * 2, w: 22, h: third },
    { caption: 'tb7200.sheets', param: 'SheetCount', x: ZONE_X + 22, y: third * 2, w: 30, h: third },
    { caption: 'tb7200.paper', param: 'PaperSize', x: ZONE_X + 52, y: third * 2, w: zone - 52, h: third },
  ];
}

/**
 * The ISO 7200 layout. Captions are written by `t`; pens and letter heights are the graphic standard's. The logo sits at
 * the right end of the owner's cell: the standard lets the owner be "the owner's name, an abridged trade name or a logotype".
 */
export function iso7200TitleBlock(t: (key: Iso7200Caption) => string = (key) => ISO7200_CAPTIONS_EN[key], standard: TitleBlockMetrics = DEFAULT_TITLE_BLOCK_METRICS): TitleBlockTemplate {
  const { titleOuter, titleDivider, titleRule } = standard.sheet;
  const type = standard.type;
  const { w, h } = TITLE_BLOCK_MM;
  let n = 0;
  const id = (): string => `${ISO7200_ID_PREFIX}${++n}`;
  const items: TemplateItem[] = [{ id: id(), kind: 'rect', x: 0, y: 0, w, h, weight: titleOuter }];
  const line = (x1: number, y1: number, x2: number, y2: number, weight = titleRule): void => { items.push({ id: id(), kind: 'line', x1, y1, x2, y2, weight }); };
  line(ZONE_X, 0, ZONE_X, h, titleDivider);
  const all = cells();
  // The lower edge of every cell that does not end the block, and the right edge of every cell that does not end its zone, once each.
  const drawn = new Set<string>();
  for (const cell of all) {
    const bottom = `h:${cell.x}:${cell.x + cell.w}:${cell.y + cell.h}`;
    if (cell.y + cell.h < h - 1e-9 && !drawn.has(bottom)) { drawn.add(bottom); line(cell.x, cell.y + cell.h, cell.x + cell.w, cell.y + cell.h); }
    const side = `v:${cell.x + cell.w}:${cell.y}`;
    if (cell.x + cell.w < w - 1e-9 && cell.x + cell.w !== ZONE_X && !drawn.has(side)) { drawn.add(side); line(cell.x + cell.w, cell.y, cell.x + cell.w, cell.y + cell.h); }
  }
  for (const cell of all) {
    items.push({ id: id(), kind: 'text', x: cell.x + 2, y: cell.y + 2.9, size: type.caption, text: t(cell.caption), muted: true, fit: cell.w - 4 });
    // The owner's cell leaves room at its right end for the logo.
    const fit = cell.param === 'Organisation' ? cell.w - 4 - LOGO_W : cell.w - 4;
    items.push({ id: id(), kind: 'text', x: cell.x + 2, y: cell.y + cell.h - 1.4, size: cell.large ? type.scale : type.value, text: `{${cell.param}}`, fit, lines: MAX_CELL_LINES, top: cell.y + CAPTION_BOTTOM, ...(cell.bold ? { bold: true } : {}) });
  }
  items.push({ id: id(), kind: 'logo', x: ZONE_X - LOGO_W - 2, y: 1, w: LOGO_W, h: 8 });
  return { items };
}
