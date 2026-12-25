/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #977: the lines of a text, a tag and a leader lie left, centred or right in their block, the insertion point is the left, the
 * middle or the right of it, and the figure of a linear dimension stands at either end of its line or on its middle. Read off the
 * paper (`viewportAnnotations`), the DXF and the PDF; with no alignment everything is where it was, to the digit.
 */

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dxfText } from './__fixtures__/dxf-text.js';
import { dimensionLayout } from './dimension-figure.js';
import type { ProjectDocument, ProjectSheet, SheetViewport } from './document.js';
import { DEFAULT_DIM_STYLE, type TextStyle } from './draft-styles.js';
import { DEFAULT_TEXT_STYLE } from './draft-look.js';
import { readShape } from './draft-read.js';
import type { DraftEntity, TextAlign } from './draft-types.js';
import { exportPdf } from './export.js';
import { viewportAnnotations, type SheetAnnotations } from './sheet-annotations.js';
import { sheetGraphic, type SheetText } from './sheet-graphic.js';
import { readDimStyles, readTextStyles } from './standards-read.js';
import { isFreeText, reanchored, textRun } from './text-align.js';
import { textBlock } from './text-block.js';
import { textBoxOf } from './text-leader.js';
import { tableWidthEm } from './text-advance.js';

const SIZE = 2.5;
const ROOM = 'Dormitor 2\n03\n14.49 m²';
const W = Math.max(...ROOM.split('\n').map((l) => tableWidthEm(l))) * SIZE;
const ALIGNS: TextAlign[] = ['left', 'center', 'right'];

type Frame = { kx: 1 | -1; ky: 1 | -1 };
const print = (shape: Record<string, unknown>, params: DraftEntity['params'] = {}, o: { scale?: number; frame?: Frame; style?: Partial<TextStyle> } = {}) => {
  const scale = o.scale ?? 100, frame = o.frame ?? { kx: 1, ky: 1 };
  const k = 1000 / scale;
  const vp = { id: 'vp', viewId: 'v', x: 0, y: 0, scale } as unknown as SheetViewport;
  const draft = { id: 'd', viewId: 'v', layerId: 'L', shape, params } as unknown as DraftEntity;
  const book = { textStyles: [{ ...DEFAULT_TEXT_STYLE, ...o.style }], dimStyles: [] };
  return viewportAnnotations({ view: { scale } as never, vp, at: (p) => ({ x: p.x * k * frame.kx, y: p.y * k * frame.ky }), frame, box: null }, { drafts: [draft], layers: [], groups: [], book, locale: 'en' } satisfies SheetAnnotations);
};
const text = (more: Record<string, unknown> = {}) => ({ type: 'text', p: { x: 1, y: 2 }, text: ROOM, height: 0.25, rotation: 0, ...more });
/** Where a printed text starts and ends on the paper, by the width table. */
const span = (t: SheetText) => {
  const w = tableWidthEm(t.text) * t.size, r = ((t.angle ?? 0) * Math.PI) / 180;
  const f = t.align === 'center' ? 0.5 : t.align === 'right' ? 1 : 0;
  const at = (d: number) => ({ x: t.at.x + Math.cos(r) * d, y: t.at.y - Math.sin(r) * d });
  return { start: at(-f * w), middle: at((0.5 - f) * w), end: at((1 - f) * w) };
};
const END = { left: 'start', center: 'middle', right: 'end' } as const;

describe('the block of a text', () => {
  it('puts its box left, about or right of the insertion point, and its lines in it', () => {
    for (const anchor of ALIGNS) {
      for (const align of ALIGNS) {
        const { box, lines, align: lie } = textBlock(ROOM, SIZE, undefined, undefined, undefined, { anchor, align });
        const left = anchor === 'left' ? 0 : anchor === 'center' ? -W / 2 : -W;
        expect(box.x0).toBeCloseTo(left, 9);
        expect(box.x1 - box.x0).toBeCloseTo(W, 9);
        expect(lie).toBe(align);
        for (const l of lines) expect(l.x).toBeCloseTo(left + (align === 'left' ? 0 : align === 'center' ? W / 2 : W), 9);
      }
    }
  });

  it('is as it was with no alignment, frame included', () => {
    for (const frame of [undefined, 'box', 'rounded', 'bubble', 'circle', 'hexagon'] as const) {
      const plain = textBlock(ROOM, SIZE, frame);
      expect(plain.box).toEqual({ x0: 0, y0: -SIZE, x1: W, y1: 2 * 1.25 * SIZE });
      expect(plain.lines.map((l) => [l.x, l.y])).toEqual([[0, 0], [0, 1.25 * SIZE], [0, 2 * 1.25 * SIZE]]);
      // The lines move, the frame does not: the box a tag was placed by is the box it has.
      expect(textBlock(ROOM, SIZE, frame, undefined, undefined, { align: 'center' }).frame).toEqual(plain.frame);
      expect(textBlock(ROOM, SIZE, frame, undefined, undefined, { align: 'center' }).outer).toEqual(plain.outer);
    }
  });
});

describe('a text on the paper', () => {
  it('with no alignment is printed to the digit where it was, at every rotation and scale', () => {
    for (const rotation of [0, 0.4, Math.PI / 2, Math.PI, -2]) {
      for (const scale of [50, 100, 200]) {
        const { texts } = print(text({ rotation }), {}, { scale });
        // The layout before #977: each line a pitch under the one before, from the insertion point, turned as it reads.
        let deg = (Math.atan2(Math.sin(rotation), Math.cos(rotation)) * 180) / Math.PI;
        deg = ((deg % 360) + 540) % 360 - 180;
        if (deg >= 90 - 1e-6) deg -= 180;
        else if (deg < -90 - 1e-6) deg += 180;
        const r = (deg * Math.PI) / 180;
        // The annotation is drawn for the view's own scale, so it prints at that size.
        const px = 0.25 * (1000 / scale);
        const p = { x: 1 * (1000 / scale), y: 2 * (1000 / scale) };
        expect(texts.map(({ dxf: _, ref: __, ...t }) => t)).toEqual(ROOM.split('\n').map((line, i) => {
          const shift = i * 1.25 * px;
          return { at: { x: p.x - shift * Math.sin(r), y: p.y + shift * Math.cos(r) }, text: line, size: px, align: 'left', ...(deg ? { angle: -deg } : {}), colour: '#000' };
        }));
      }
    }
  });

  it('is aligned by its style, and its own override wins', () => {
    expect(print(text(), {}, { style: { align: 'right' } }).texts.map((t) => t.align)).toEqual(['right', 'right', 'right']);
    expect(print(text(), { 'o.align': 'center' }, { style: { align: 'right' } }).texts.map((t) => t.align)).toEqual(['center', 'center', 'center']);
    // A value no version wrote is no alignment.
    expect(print(text(), { 'o.align': 'sideways' }).texts.map((t) => t.align)).toEqual(['left', 'left', 'left']);
  });

  for (const rotation of [0, 0.4, Math.PI / 2, -Math.PI / 3]) {
    for (const scale of [50, 100, 200]) {
      it(`turned ${rotation.toFixed(2)} at 1:${scale}, its lines share the edge they are aligned to, and that edge is the insertion point's`, () => {
        const k = 1000 / scale;
        for (const align of ALIGNS) {
          const { texts } = print(text({ rotation, ...(align === 'left' ? {} : { align }) }), { 'o.align': align }, { scale });
          const deg = -(texts[0].angle ?? 0) * (Math.PI / 180);
          texts.forEach((t, i) => {
            const held = span(t)[END[align]];
            const down = i * 1.25 * t.size;
            expect(held.x).toBeCloseTo(1 * k - down * Math.sin(deg), 6);
            expect(held.y).toBeCloseTo(2 * k + down * Math.cos(deg), 6);
          });
        }
      });
    }
  }

  it('a tag keeps its frame while its lines are centred in it', () => {
    const left = print(text({ frame: 'box' }), { labelOf: 'G' });
    const centred = print(text({ frame: 'box' }), { labelOf: 'G', 'o.align': 'center' });
    expect(centred.strokes).toEqual(left.strokes);
    const xs = centred.strokes[0].runs[0].map((p) => p.x);
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    for (const t of centred.texts) expect(span(t).middle.x).toBeCloseTo(middle, 9);
  });

  it('the frame and the picking box of a centred text are about its insertion point', () => {
    const { strokes } = print(text({ frame: 'box', align: 'center' }), { 'o.align': 'center' });
    const xs = strokes[0].runs[0].map((p) => p.x);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(10, 9);
    const box = textBoxOf({ x: 1, y: 2 }, ROOM, 0.25, 0, undefined, -1, undefined, 'center');
    expect((box[0].x + box[1].x) / 2).toBeCloseTo(1, 9);
  });
});

describe('moving the insertion point', () => {
  const shape = readShape(text(), 'x') as Extract<DraftEntity['shape'], { type: 'text' }>;

  it('leaves the block where it is, turned, folded to read and in a mirrored view', () => {
    for (const [kx, ky] of [[1, 1], [1, -1], [-1, -1]] as const) {
      const frame: Frame = { kx, ky };
      for (const rotation of [0, 0.4, Math.PI / 2, Math.PI, -2]) {
        const before = print({ ...shape, rotation }, {}, { frame }).texts;
        for (const align of ['center', 'right'] as const) {
          const moved = reanchored({ ...shape, rotation }, align, W / 10, { up: ky === 1 ? -1 : 1, right: kx });
          expect(moved.align).toBe(align);
          // Drawn left in its block still, so every line is where it was.
          const after = print(moved as never, {}, { frame }).texts;
          after.forEach((t, i) => {
            expect(span(t).start.x).toBeCloseTo(span(before[i]).start.x, 6);
            expect(span(t).start.y).toBeCloseTo(span(before[i]).start.y, 6);
          });
          const back = reanchored(moved, undefined, W / 10, { up: ky === 1 ? -1 : 1, right: kx });
          expect(back.align).toBeUndefined();
          expect(back.p.x).toBeCloseTo(shape.p.x, 9);
          expect(back.p.y).toBeCloseTo(shape.p.y, 9);
        }
      }
    }
    expect(reanchored(shape, 'left', 1, { up: 1, right: 1 })).toBe(shape);
  });

  it('is for a text a person wrote, not for a tag or a mark', () => {
    const d = (params: DraftEntity['params']): DraftEntity => ({ id: 'd', viewId: 'v', layerId: '0', shape, params });
    expect(isFreeText(d({ textStyle: 's', 'o.align': 'center', atype: 't', ptext: true }))).toBe(true);
    expect(isFreeText(d({ labelOf: 'G' }))).toBe(false);
    expect(isFreeText(d({ sectionOf: 'v' }))).toBe(false);
  });

  it('a text reads the other way where the screen folds it', () => {
    expect(textRun(0, { up: 1, right: 1 }).x).toBeCloseTo(1, 9);
    expect(textRun(Math.PI, { up: 1, right: 1 }).x).toBeCloseTo(1, 9);
    expect(textRun(0, { up: 1, right: -1 }).x).toBeCloseTo(-1, 9);
  });
});

describe('a leader\'s text', () => {
  const leader = (dx: number) => ({ type: 'leader', pts: [{ x: 0, y: 0 }, { x: dx, y: 0 }], text: ROOM, height: 0.25 });

  it('reads towards its line with no alignment, and keeps its block when its lines are aligned', () => {
    expect(print(leader(1)).texts.map((t) => t.align)).toEqual(['left', 'left', 'left']);
    expect(print(leader(-1)).texts.map((t) => t.align)).toEqual(['right', 'right', 'right']);
    for (const dx of [1, -1]) {
      const plain = print(leader(dx)).texts.map(span);
      const [x0, x1] = [Math.min(...plain.map((s) => s.start.x)), Math.max(...plain.map((s) => s.end.x))];
      for (const align of ALIGNS) {
        const lines = print(leader(dx), { 'o.align': align }).texts.map(span);
        expect(Math.min(...lines.map((s) => s.start.x))).toBeCloseTo(x0, 6);
        expect(Math.max(...lines.map((s) => s.end.x))).toBeCloseTo(x1, 6);
        const held = lines.map((s) => s[END[align]].x);
        for (const x of held) expect(x).toBeCloseTo(align === 'left' ? x0 : align === 'right' ? x1 : (x0 + x1) / 2, 6);
      }
    }
  });
});

describe('a dimension\'s figure along its line', () => {
  const dim = (more: Record<string, unknown> = {}) => ({ type: 'dimension', variant: 'aligned', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, at: { x: 0, y: 1 }, height: 0.25, ...more });
  const INSET = DEFAULT_DIM_STYLE.arrowSize;

  it('stands on the middle by default, at an end by choice, clear of the end\'s mark', () => {
    const at = (params: DraftEntity['params']) => print(dim(), params).texts[0];
    expect(at({})).toEqual(at({ 'o.figureAlign': 'center' }));
    expect(at({}).align).toBe('center');
    expect(at({}).at.x).toBeCloseTo(20, 9);
    expect([at({ 'o.figureAlign': 'left' }).align, at({ 'o.figureAlign': 'left' }).at.x]).toEqual(['left', expect.closeTo(INSET, 9)]);
    expect([at({ 'o.figureAlign': 'right' }).align, at({ 'o.figureAlign': 'right' }).at.x]).toEqual(['right', expect.closeTo(40 - INSET, 9)]);
    expect(at({ 'o.figureAlign': 'left' }).at.y).toBe(at({}).at.y);
  });

  it('left is where it starts to read: drawn the other way round, upright and mirrored', () => {
    expect(print(dim({ a: { x: 4, y: 0 }, b: { x: 0, y: 0 } }), { 'o.figureAlign': 'left' }).texts[0].at.x).toBeCloseTo(INSET, 9);
    // Upright on a plan (y down): it reads bottom to top, so left is the lower end.
    const upright = print(dim({ b: { x: 0, y: 4 }, at: { x: 1, y: 0 } }), { 'o.figureAlign': 'left' }).texts[0];
    expect(upright.angle).toBeCloseTo(90, 9);
    expect(upright.at.y).toBeCloseTo(40 - INSET, 9);
    // A side view runs its x leftwards on the paper: the drawing's far end is the paper's left one.
    const mirrored = print(dim(), { 'o.figureAlign': 'left' }, { frame: { kx: -1, ky: -1 } }).texts[0];
    expect(mirrored.at.x).toBeCloseTo(-40 + INSET, 9);
  });

  it('a figure moved by hand stays where it was put', () => {
    const moved = dim({ textAt: { x: 2, y: 3 } });
    // All it prints is the same; only the drawing check's note of where it would go back to (`home`) follows the alignment.
    const printed = (params?: Record<string, string>) => JSON.stringify(print(moved, params), (k, v: unknown) => (k === 'home' ? undefined : v));
    expect(printed({ 'o.figureAlign': 'right' })).toEqual(printed());
    expect(dimensionLayout(moved as never, { figureAlign: 'left' }, { up: -1, right: 1 }).textAlign).toBeUndefined();
  });
});

describe('alignment in a project file', () => {
  it('is read back from a style, a dimension style and a text, and an older file or a value nobody wrote reads as before', () => {
    expect(readTextStyles({ textStyles: [{ id: 'a', align: 'center' }, { id: 'b', align: 'left' }, { id: 'c', align: 'sideways' }, { id: 'd' }] }).slice(1).map((s) => 'align' in s && s.align)).toEqual(['center', false, false, false]);
    expect(readDimStyles({ dimStyles: [{ id: 'a', figureAlign: 'left' }, { id: 'b', figureAlign: 'center' }, { id: 'c' }] }).slice(1).map((s) => 'figureAlign' in s && s.figureAlign)).toEqual(['left', false, false]);
    expect(readShape(text({ align: 'right' }), 'x')).toEqual(text({ align: 'right' }));
    expect(readShape(text({ align: 'left' }), 'x')).toEqual(text());
    expect(readShape(text({ align: 'sideways' }), 'x')).toEqual(text());
  });
});

describe('in the DXF and the PDF', () => {
  const SHEET: ProjectSheet = { id: 's', number: 'A-101', name: 'Plan', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [] };
  const DOC: ProjectDocument = { name: 'House', models: [], sheets: [SHEET], views: [] };
  const sheetOf = (texts: SheetText[]) => ({ ...sheetGraphic(SHEET, DOC, new Map()), texts });
  const at100 = (align: TextAlign, rotation: number) => print(text({ p: { x: 20, y: 15 }, rotation, ...(align === 'left' ? {} : { align }) }), { 'o.align': align }).texts;

  it('a TEXT carries the alignment code and its alignment point (72, 11, 21)', () => {
    for (const align of ALIGNS) {
      const rows = dxfText(sheetOf(at100(align, 0))).split(/\r?\n/).map((l) => l.trim());
      const entities: string[][] = [];
      for (let i = 0; i + 1 < rows.length; i += 2) {
        if (rows[i] === '0') entities.push([]);
        entities.at(-1)?.push(rows[i], rows[i + 1]);
      }
      const texts = entities.filter((e) => e[1] === 'TEXT');
      const code = (e: string[], c: string) => { for (let i = 2; i + 1 < e.length; i += 2) if (e[i] === c) return Number(e[i + 1]); return undefined; };
      expect(texts).toHaveLength(3);
      texts.forEach((e, i) => {
        expect(code(e, '72')).toBe({ left: undefined, center: 1, right: 2 }[align]);
        const [x, y] = align === 'left' ? ['10', '20'] : ['11', '21'];
        expect(code(e, x)).toBeCloseTo(200, 4);
        expect(code(e, y)).toBeCloseTo(297 - (150 + i * 1.25 * SIZE), 4);
      });
    }
  });

  for (const rotation of [0, Math.PI / 2, 0.5]) {
    it(`each line in the PDF starts, is centred or ends on the insertion point's edge, turned ${rotation.toFixed(2)}`, async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const fonts = `${join(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'standard_fonts')}/`;
      for (const align of ALIGNS) {
        const texts = at100(align, rotation);
        const task = pdfjs.getDocument({ data: await exportPdf([sheetOf(texts)]), standardFontDataUrl: fonts });
        try {
          const { items } = await (await (await task.promise).getPage(1)).getTextContent();
          for (const t of texts) {
            const item = items.find((i) => 'str' in i && i.str === t.text);
            if (!item || !('transform' in item)) throw new Error(`"${t.text}" is not in the PDF`);
            const [a, b, , , e, f] = item.transform as number[];
            const size = Math.hypot(a, b), along = align === 'left' ? 0 : align === 'center' ? item.width / 2 : item.width;
            expect(Math.abs(((e + (a / size) * along) * 25.4) / 72 - t.at.x)).toBeLessThan(0.1);
            expect(Math.abs(297 - ((f + (b / size) * along) * 25.4) / 72 - t.at.y)).toBeLessThan(0.1);
          }
        } finally {
          await task.destroy();
        }
      }
    });
  }
});
