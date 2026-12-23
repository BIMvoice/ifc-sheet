/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The engine's sheet said "As indicated" in English in a Romanian title block (left open in #1190): `statedScale` called
 * `sheetScaleLine` without the words of the sheet's language, which the app passes (`useSheetParams.ts`).
 */

import { describe, expect, it } from 'vitest';
import type { ProjectDocument, ProjectSheet } from './document.js';
import { sheetGraphic } from './sheet-graphic.js';
import { TITLE_BLOCK_CAPTIONS_RO, romanianTitleBlock } from './title-block-ro.js';
import type { TitleBlockTemplate } from './title-block-template.js';

const vp = (id: string, viewId: string, scale: number) => ({ id, viewId, x: 150, y: 120, scale, width: 0, height: 0, center: null });
const sheetOf = (...scales: number[]): ProjectSheet => ({ id: 's1', number: 'A-101', name: 'Plan', createdAt: 0, paper: 'A1', orientation: 'landscape', viewports: scales.map((s, i) => vp(`vp${i}`, `v${i}`, s)) });
const view = (i: number) => ({ id: `v${i}`, kind: 'plan', name: `Level ${i}`, createdAt: 0, cutHeight: 1.2, level: { name: `Level ${i}`, elevation: i * 3, storeyGlobalIds: [] } });

/** The lines the title block prints in its scale cell, as the sheet of `language` states it. */
function scaleLines(language: string | undefined, sheet: ProjectSheet, titleBlockTemplate?: TitleBlockTemplate): string[] {
  const doc = { name: 'House', models: [], sheets: [sheet], views: [view(0), view(1)], ...(titleBlockTemplate ? { titleBlockTemplate } : {}) } as unknown as ProjectDocument;
  const graphic = sheetGraphic(sheet, doc, new Map(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, language);
  return graphic.texts.filter((t) => t.field === 'Scale').map((t) => t.text);
}

describe('the scale a title block states on a sheet of several scales', () => {
  it('is said in Romanian on a Romanian sheet', () => {
    expect(scaleLines('ro', sheetOf(50, 100))).toEqual(['Conform indicațiilor']);
  });

  it('fits the narrow scale cell of the Romanian layout whole, on two lines', () => {
    expect(scaleLines('ro', sheetOf(50, 100), romanianTitleBlock((key) => TITLE_BLOCK_CAPTIONS_RO[key]))).toEqual(['Conform', 'indicațiilor']);
  });

  it('stays "As indicated" in English and without a language', () => {
    expect(scaleLines('en', sheetOf(50, 100))).toEqual(['As indicated']);
    expect(scaleLines(undefined, sheetOf(50, 100))).toEqual(['As indicated']);
  });

  it('is the one scale of a sheet whose drawings share it, in Romanian too', () => {
    expect(scaleLines('ro', sheetOf(100, 100))).toEqual(['1:100']);
  });
});
