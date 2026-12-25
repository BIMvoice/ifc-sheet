/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing check (#994) on synthetic sheets: one for each kind of fault, the same texts clear of each other on a clean sheet, and
 * the list in one order whatever order the sheet holds its texts in.
 */

import { describe, expect, it } from 'vitest';
import { checkDrawings, countFaults, type DrawingFaultKind } from './drawing-check.js';
import { describeDrawingFault } from './drawing-check-words.js';
import type { SheetGraphic, SheetText } from './sheet-graphic.js';
import type { SheetRef, SheetStroke } from './sheet-stroke.js';

const ring = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }];

/** A 420 x 297 sheet: the frame 10 mm in, the title block in its bottom-right corner, two drawings side by side, nothing else. */
function sheet(parts: Partial<SheetGraphic> = {}): SheetGraphic {
  return {
    sheetId: 's1', number: 'A-101', name: 'Plans', paper: { w: 420, h: 297 },
    frame: [ring(10, 10, 410, 287), ring(230, 237, 410, 287)],
    fills: [], cut: [], lines: [], pens: [], symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [],
    viewports: [{ viewId: 'v1', box: { x: 20, y: 20, w: 100, h: 100 } }, { viewId: 'v2', box: { x: 130, y: 20, w: 100, h: 100 } }],
    ...parts,
  };
}

const ref = (entity: string, kind = 'text', viewId = 'v1', part?: SheetRef['part'], leaderMm?: number): SheetRef => ({ viewId, entity, kind, ...(part ? { part } : {}), ...(leaderMm ? { leaderMm } : {}) });
const text = (at: [number, number], words: string, r?: SheetRef, extra: Partial<SheetText> = {}): SheetText => ({ at: { x: at[0], y: at[1] }, text: words, size: 2.5, align: 'left', ...(r ? { ref: r } : {}), ...extra });
const stroke = (runs: { x: number; y: number }[][], r?: SheetRef): SheetStroke => ({ colour: '#000', width: 0.2, runs, ...(r ? { ref: r } : {}) });
/** The faults of kind `k` on `s`: a fixture's other strokes may stand without their figure, which is not what the test is about. */
const only = (s: SheetGraphic, k: DrawingFaultKind) => checkDrawings([s]).filter((f) => f.kind === k);
const kinds = (s: SheetGraphic, options = {}): DrawingFaultKind[] => checkDrawings([s], options).map((f) => f.kind);

describe('the drawing check on synthetic sheets', () => {
  it('finds nothing on a sheet whose texts and lines keep clear of each other', () => {
    const clean = sheet({
      texts: [text([30, 40], '3.50', ref('a')), text([30, 60], '4.20', ref('b')), text([300, 270], 'Project', undefined, { layer: 'TITLEBLOCK' })],
      strokes: [stroke([[{ x: 30, y: 45 }, { x: 60, y: 45 }]], ref('a', 'dimension', 'v1', 'line'))],
    });
    expect(checkDrawings([clean])).toEqual([]);
    expect(countFaults([])).toEqual({ total: 0, errors: 0, warnings: 0, byKind: {} });
  });

  it('text over text: two entities on one place, not one entity', () => {
    const over = sheet({ texts: [text([30, 40], '3.50', ref('a')), text([31, 40.5], '4.20', ref('b'))] });
    const [fault, ...rest] = checkDrawings([over]);
    expect(rest).toEqual([]);
    expect(fault).toMatchObject({ sheet: 'A-101', kind: 'text-over-text', severity: 'error', safeFix: false });
    expect(fault.items.map((i) => i.text)).toEqual(['3.50', '4.20']);
    expect(fault.items.map((i) => i.entity)).toEqual(['a', 'b']);
    expect(fault.at.x).toBeGreaterThan(30);
    expect(kinds(sheet({ texts: [text([30, 40], '3.50', ref('a')), text([31, 40.5], '4.20', ref('a'))] }))).toEqual([]);
  });

  it('text over text: turned texts are measured turned, not by their corner boxes', () => {
    // A text turned 45 degrees: a figure beside it lies inside its corner box and clear of the text itself.
    const clear = sheet({ texts: [text([50, 60], '12345678', ref('a'), { angle: 45 }), text([62, 56], '1', ref('b'))] });
    expect(kinds(clear)).toEqual([]);
    const over = sheet({ texts: [text([50, 60], '12345678', ref('a'), { angle: 45 }), text([54, 56], '1', ref('b'))] });
    expect(kinds(over)).toEqual(['text-over-text']);
  });

  it('a text over the line of another dimension, not over its own', () => {
    const line = stroke([[{ x: 20, y: 38.5 }, { x: 80, y: 38.5 }]], ref('dim1', 'dimension', 'v1', 'line'));
    const [fault, ...rest] = only(sheet({ texts: [text([30, 40], 'Hall', ref('tag1'))], strokes: [line] }), 'text-over-dimension-line');
    expect(rest).toEqual([]);
    expect(fault).toMatchObject({ kind: 'text-over-dimension-line', severity: 'error' });
    expect(fault.items.map((i) => i.entity)).toEqual(['tag1', 'dim1']);
    expect(only(sheet({ texts: [text([30, 40], '3.50', ref('dim1', 'dimension', 'v1', 'figure'))], strokes: [line] }), 'text-over-dimension-line')).toEqual([]);
  });

  it('a text over the line or the thin line of another level mark, not over its own', () => {
    // Two marks 4 mm apart: the line of the upper one runs through the figure of the lower one, whose foot is 2.9 mm over its own line.
    const mark = (id: string, y: number) => ({
      line: stroke([[{ x: 27, y }, { x: 42, y }]], ref(id, 'level')), figure: text([33, y - 2.9], y === 50 ? '+16.00' : '+16.40', ref(id, 'level')),
    });
    const [upper, lower] = [mark('upper', 46), mark('lower', 50)];
    const [fault, ...rest] = checkDrawings([sheet({ texts: [upper.figure, lower.figure], strokes: [upper.line, lower.line] })]);
    expect(rest).toEqual([]);
    expect(fault).toMatchObject({ kind: 'text-over-level-line', severity: 'error' });
    expect(fault.items.map((i) => i.entity)).toEqual(['lower', 'upper']);
    const apart = mark('upper', 44);
    expect(kinds(sheet({ texts: [apart.figure, lower.figure], strokes: [apart.line, lower.line] }))).toEqual([]);
  });

  it('a text over the outline of a cut face, when a drafted entity prints it', () => {
    const cut = [[{ x: 40, y: 30 }, { x: 40, y: 80 }]];
    expect(kinds(sheet({ cut, texts: [text([30, 40], 'Living room', ref('tag1'))] }))).toEqual(['text-over-cut']);
    expect(checkDrawings([sheet({ cut, texts: [text([30, 40], 'Living room', ref('tag1'))] })])[0].severity).toBe('warning');
    expect(kinds(sheet({ cut, texts: [text([30, 40], 'Living room')] }))).toEqual([]);
    expect(kinds(sheet({ cut, texts: [text([100, 40], 'Living room', ref('tag1'))] }))).toEqual([]);
  });

  it('the annotation of one view over the drawing beside it, once for the entity', () => {
    const into = sheet({ texts: [text([140, 40], 'Hall', ref('tag1', 'text', 'v1'))], strokes: [stroke([[{ x: 100, y: 60 }, { x: 150, y: 60 }]], ref('dim2', 'dimension', 'v1', 'line')), stroke([[{ x: 100, y: 70 }, { x: 150, y: 70 }]], ref('dim2', 'dimension', 'v1', 'line'))] });
    const faults = only(into, 'over-neighbour-drawing');
    expect(faults.map((f) => f.kind)).toEqual(['over-neighbour-drawing', 'over-neighbour-drawing']);
    expect(faults.map((f) => f.items[0].entity).sort()).toEqual(['dim2', 'tag1']);
    expect(faults[0].items[1]).toEqual({ what: 'viewport', viewId: 'v2' });
    expect(kinds(sheet({ texts: [text([30, 40], 'Hall', ref('tag1', 'text', 'v1')), text([140, 40], 'Hall', ref('tag2', 'text', 'v2'))] }))).toEqual([]);
  });

  it('anything past the frame line, a text or a stroke', () => {
    const faults = checkDrawings([sheet({ texts: [text([5, 40], 'Edge')], strokes: [stroke([[{ x: 20, y: 290 }, { x: 60, y: 290 }]])] })]);
    expect(faults.map((f) => f.kind)).toEqual(['outside-frame', 'outside-frame']);
    expect(faults.map((f) => f.items[0].what)).toEqual(['text', 'stroke']);
  });

  it('annotation over the title block, never the title block\'s own texts', () => {
    const own = text([240, 250], 'Project', undefined, { layer: 'TITLEBLOCK' });
    expect(kinds(sheet({ texts: [own] }))).toEqual([]);
    const faults = only(sheet({ texts: [own, text([240, 250], 'Hall', ref('tag1'))], strokes: [stroke([[{ x: 200, y: 260 }, { x: 260, y: 260 }]], ref('dim1', 'dimension', 'v1', 'line'))] }), 'over-title-block');
    expect(faults.map((f) => f.kind)).toEqual(['over-title-block', 'over-title-block']);
  });

  it('the ticks of a dimension or the triangle of a level mark with no figure', () => {
    const ticks = stroke([[{ x: 30, y: 45 }, { x: 31, y: 44 }]], ref('dim1', 'dimension', 'v1', 'tick'));
    const triangle = stroke([ring(60, 60, 64, 64)], ref('lv1', 'level'));
    const bare = checkDrawings([sheet({ strokes: [ticks, triangle] })]);
    expect(bare.map((f) => f.kind)).toEqual(['mark-without-figure', 'mark-without-figure']);
    expect(bare.map((f) => f.items[0].entity).sort()).toEqual(['dim1', 'lv1']);
    expect(kinds(sheet({ strokes: [ticks, triangle], texts: [text([30, 30], '3.50', ref('dim1', 'dimension', 'v1', 'figure')), text([70, 62], '+2.70', ref('lv1', 'level'))] }))).toEqual([]);
  });

  it('a figure far from its line, by the length of its leader', () => {
    const figure = (mm: number) => sheet({ texts: [text([30, 40], '3.50', ref('dim1', 'dimension', 'v1', 'figure', mm))] });
    expect(kinds(figure(10))).toEqual([]);
    const [fault] = checkDrawings([figure(22.5)]);
    expect(fault).toMatchObject({ kind: 'long-leader', severity: 'warning', value: 22.5 });
    expect(kinds(figure(10), { maxLeaderMm: 8 })).toEqual(['long-leader']);
  });

  it('a text under 1.8 mm on the paper', () => {
    const [fault] = checkDrawings([sheet({ texts: [text([30, 40], 'fine', undefined, { size: 1.5 })] })]);
    expect(fault).toMatchObject({ kind: 'text-too-small', severity: 'warning', value: 1.5 });
    expect(kinds(sheet({ texts: [text([30, 40], 'fine', undefined, { size: 1.8 })] }))).toEqual([]);
    expect(kinds(sheet({ texts: [text([30, 40], 'fine', undefined, { size: 1.5 })] }), { minTextMm: 1.2 })).toEqual([]);
  });

  it('lists in one order whatever order the sheet holds its texts in, and says each fault in both languages', () => {
    const texts = [text([30, 40], '3.50', ref('a')), text([31, 40.5], '4.20', ref('b')), text([5, 40], 'Edge'), text([80, 90], 'small', undefined, { size: 1.2 })];
    const forward = checkDrawings([sheet({ texts })]);
    const reversed = checkDrawings([sheet({ texts: [...texts].reverse() })]);
    expect(reversed.map((f) => [f.kind, f.at])).toEqual(forward.map((f) => [f.kind, f.at]));
    expect(forward.map((f) => f.kind)).toEqual(['text-over-text', 'outside-frame', 'text-too-small']);
    expect(describeDrawingFault(forward[0], 'en')).toBe('The text "3.50" is printed over the text "4.20".');
    expect(describeDrawingFault(forward[0], 'ro')).toBe('Textul "3.50" este tipărit peste textul "4.20".');
    expect(countFaults(forward)).toEqual({ total: 3, errors: 2, warnings: 1, byKind: { 'text-over-text': 1, 'outside-frame': 1, 'text-too-small': 1 } });
  });
});
