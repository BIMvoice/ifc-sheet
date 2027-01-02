/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The links of the PDF `exportPdf` writes: a reference on a plan opens the page of the sheet it names, and stands round its text. On papers of
 * different sizes, so a box measured on another page's height would show.
 */

import { describe, expect, it } from 'vitest';
import type { DraftEntity } from './draft-types.js';
import { DEFAULT_DIM_STYLE } from './draft-styles.js';
import type { ProjectView, SheetViewport } from './document.js';
import { exportPdf } from './export.js';
import { textLinkBox, type LinkBox } from './pdf-links.js';
import { viewportAnnotations } from './sheet-annotations.js';
import type { SheetGraphic, SheetText } from './sheet-graphic.js';

const MM = 72 / 25.4;
const sheet = (number: string, w: number, h: number, views: string[], texts: SheetText[] = []): SheetGraphic => ({
  sheetId: `id-${number}`, number, name: number, paper: { w, h }, frame: [], fills: [], cut: [], lines: [], pens: [], symbols: { strokes: [], solids: [] },
  marks: [], texts, images: [], underlays: [], viewports: views.map((viewId) => ({ viewId, box: { x: 0, y: 0, w: 10, h: 10 } })),
});
/** The texts of a plan that carries an elevation mark, a section's reference, a detail mark and a typed note, as the sheet prints them. */
const draft = (id: string, text: string, x: number, params: DraftEntity['params'] = {}, rotation = 0) =>
  ({ id, viewId: 'plan', layerId: 'L', shape: { type: 'text', p: { x, y: 1 }, text, height: 0.3, rotation }, params }) as unknown as DraftEntity;
const marks = viewportAnnotations(
  { view: { id: 'plan', kind: 'plan', name: 'P', createdAt: 0 } as unknown as ProjectView, vp: { id: 'vp', viewId: 'plan', x: 0, y: 0, scale: 100 } as unknown as SheetViewport, at: (p) => ({ x: 100 + p.x * 10, y: 100 - p.y * 10 }), frame: { kx: 1, ky: -1 }, box: null },
  {
    drafts: [draft('plan:elevation:south~xref:label', '1 / A-201', 1, {}, Math.PI / 2), draft('s~xref', '1 / A-301', 4, { referenceOf: 'sec' }), draft('d', '1/A-901', 7, { detailOf: 'det' }), draft('n', 'see 1 / A-301', 10)],
    layers: [], groups: [], book: { textStyles: [], dimStyles: [DEFAULT_DIM_STYLE] }, locale: 'en',
  },
).texts;

/** Every link of the file: the page it is on and the one it opens (from 1), its box in mm from the top left. */
function linksOf(pdf: Uint8Array) {
  const file = Buffer.from(pdf).toString('latin1');
  const pages = [...file.matchAll(/(\d+) 0 obj\n<<\/Type \/Page\n[^]*?endobj/g)].map((m) => ({ id: m[1], text: m[0] }));
  return pages.flatMap(({ text }, i) => {
    const height = Number(/\/MediaBox \[0 0 [\d.]+ ([\d.]+)\]/.exec(text)![1]);
    return [...text.matchAll(/\/Subtype \/Link[^]*?\/Rect \[([^\]]+)\][^]*?\/Dest \[(\d+) 0 R \/Fit\]/g)].map((m) => {
      const [x0, y0, x1, y1] = m[1].trim().split(/\s+/).map(Number);
      return { page: i + 1, to: pages.findIndex((p) => p.id === m[2]) + 1, x: Math.min(x0, x1) / MM, y: (height - Math.max(y0, y1)) / MM, w: Math.abs(x1 - x0) / MM, h: Math.abs(y1 - y0) / MM };
    });
  });
}

describe('the links of a PDF of sheets', () => {
  const set = [sheet('A-101', 420, 297, ['plan'], marks), sheet('A-201', 594, 420, ['south']), sheet('A-301', 841, 594, ['sec']), sheet('A-901', 420, 297, ['det'])];

  it('open the sheet a mark names, from a box round its text, and not from a text a person typed', async () => {
    const links = linksOf(await exportPdf(set));
    expect(links.map((l) => [l.page, l.to])).toEqual([[1, 2], [1, 3], [1, 4]]);
    const [south, section] = links;
    // The south mark reads up the page from (110, 90); the section's runs along it from (140, 90).
    expect(south.h).toBeGreaterThan(2 * south.w);
    expect([south.x < 110, south.x + south.w > 110, south.y < 85, south.y + south.h > 90]).toEqual([true, true, true, true]);
    expect(section.w).toBeGreaterThan(2 * section.h);
    expect([section.x < 140, section.x + section.w > 145, section.y < 90, section.y + section.h > 90]).toEqual([true, true, true, true]);
  });

  it('are left out for a sheet that is not in the file, or that does not hold the view', async () => {
    const [plan, , section, detail] = set;
    expect(linksOf(await exportPdf([plan, section, detail])).map((l) => l.to)).toEqual([2, 3]);
    expect(linksOf(await exportPdf([plan, sheet('A-301', 420, 297, ['other'])]))).toEqual([]);
  });

  it('stand on their text whichever way it is anchored', () => {
    const at = { x: 50, y: 50 };
    const round = ({ x, y, w, h }: LinkBox) => [x, y, w, h].map((n) => Number(n.toFixed(6)));
    expect(round(textLinkBox({ at, size: 2, align: 'center' }, 10))).toEqual([44.4, 47.9, 11.2, 2.7]);
    expect(textLinkBox({ at, size: 2, align: 'right' }, 10).x).toBeCloseTo(50 - 10 - 0.6);
    expect(round(textLinkBox({ at, size: 2, angle: 90 }, 10))).toEqual([47.9, 39.4, 2.7, 11.2]);
  });
});
