/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #978: a text with a width wraps in it, lies left, centred, right or justified, and prints the same lines on the paper, in the SVG,
 * the PDF and the DXF. A text without a width is laid out as before, field for field.
 */

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dxfText } from './__fixtures__/dxf-text.js';
import type { ProjectDocument, ProjectSheet, SheetViewport } from './document.js';
import type { TextStyle } from './draft-styles.js';
import { DEFAULT_TEXT_STYLE } from './draft-look.js';
import { readShape } from './draft-read.js';
import type { AnnotationShape, DraftEntity } from './draft-types.js';
import { exportPdf } from './export.js';
import { viewportAnnotations, type SheetAnnotations } from './sheet-annotations.js';
import { sheetGraphic, type SheetText } from './sheet-graphic.js';
import { exportSvg } from './svg-export.js';
import { textBlock } from './text-block.js';
import { textBoxOf, textLeaderOf } from './text-leader.js';
import { annotationAtFactor } from './viewport-annotation.js';
import { justifiedWords, wrapLines, wrapWidthEm, wrapWidthOf, type LineAlign } from './text-wrap.js';
import { withWrapWidth, wrapHandleOf, wrapWidthAt } from './text-wrap-grip.js';

const PARA = 'The walls of the ground floor are rendered in lime plaster, painted white, with a plinth of stone.\nSee detail 4.';
type Frame = { kx: 1 | -1; ky: 1 | -1 };

const print = (shape: Record<string, unknown>, params: DraftEntity['params'] = {}, o: { scale?: number; viewScale?: number; frame?: Frame; style?: Partial<TextStyle> } = {}) => {
  const scale = o.scale ?? 100, frame = o.frame ?? { kx: 1, ky: 1 };
  const k = 1000 / scale;
  const vp = { id: 'vp', viewId: 'v', x: 0, y: 0, scale } as unknown as SheetViewport;
  const draft = { id: 'd', viewId: 'v', layerId: 'L', shape, params } as unknown as DraftEntity;
  const book = { textStyles: [{ ...DEFAULT_TEXT_STYLE, ...o.style }], dimStyles: [] };
  return viewportAnnotations({ view: { scale: o.viewScale ?? scale } as never, vp, at: (p) => ({ x: p.x * k * frame.kx, y: p.y * k * frame.ky }), frame, box: null }, { drafts: [draft], layers: [], groups: [], book, locale: 'en' } satisfies SheetAnnotations);
};
/** A 0.25 m high text (2.5 mm at 1:100) in a 4 m (40 mm) box. */
const text = (more: Record<string, unknown> = {}) => ({ type: 'text', p: { x: 20, y: 15 }, text: PARA, height: 0.25, rotation: 0, width: 4, ...more });
const strip = (texts: SheetText[]) => texts.map(({ dxf: _, ...t }) => t);

describe('the line breaker', () => {
  it('breaks between words, keeps typed line breaks, and no line but a lone word passes the width', () => {
    const lines = wrapLines(PARA, 16);
    expect(lines.length).toBeGreaterThan(3);
    expect(lines.map((l) => l.text).join(' ').replace(/ +/g, ' ')).toBe(PARA.replace('\n', ' '));
    // The typed break: "See detail 4." starts a line of its own and ends the text.
    expect(lines.at(-1)).toMatchObject({ text: 'See detail 4.', last: true });
    expect(lines.filter((l) => l.last)).toHaveLength(2);
    for (const l of lines) {
      expect(l.width).toBeCloseTo(wrapWidthEm(l.text), 9);
      if (l.words.length > 1) expect(l.width).toBeLessThanOrEqual(16 + 1e-9);
    }
    // Greedy: the next word would not have fitted on any line before a break.
    lines.forEach((l, i) => {
      const next = lines[i + 1];
      if (l.last || !next) return;
      expect(wrapWidthEm(`${l.text} ${next.words[0].text}`)).toBeGreaterThan(16);
    });
  });

  it('puts a word longer than the width on a line of its own, runs it past the width and never splits it', () => {
    const lines = wrapLines('a Donaudampfschifffahrtsgesellschaft b', 4);
    expect(lines.map((l) => l.text)).toEqual(['a', 'Donaudampfschifffahrtsgesellschaft', 'b']);
    expect(lines[1].width).toBeGreaterThan(4);
    expect(wrapLines('x', 0.001).map((l) => l.text)).toEqual(['x']);
  });

  it('keeps empty paragraphs and counts runs of spaces as one', () => {
    expect(wrapLines('one  two\n\nthree', 100).map((l) => l.text)).toEqual(['one two', '', 'three']);
  });

  it('measures sans by Inter, bold wider, and other faces by the width table', () => {
    expect(wrapWidthEm('0')).toBeCloseTo(1292 / 2048, 12);
    expect(wrapWidthEm('Ș')).toBeCloseTo(1314 / 2048, 12);
    expect(wrapWidthEm('word', { bold: true })).toBeGreaterThan(wrapWidthEm('word'));
    expect(wrapWidthEm('word', { font: 'mono' })).toBeCloseTo(4 * 0.6, 12);
  });

  it('spreads a justified line to the width, but not the last line of a paragraph', () => {
    const lines = wrapLines(PARA, 16);
    const spread = justifiedWords(lines[0], 16);
    expect(spread).not.toBeNull();
    expect(spread?.[0].x).toBe(0);
    const end = spread?.at(-1);
    expect((end?.x ?? 0) + (end?.width ?? 0)).toBeCloseTo(16, 9);
    expect(justifiedWords(lines.find((l) => l.last) ?? lines[0], 16)).toBeNull();
  });
});

describe('the block of a text with a width', () => {
  const H = 2.5, W = 40;

  it('is as wide as the width, whatever its words, and as many lines high as it breaks into', () => {
    const block = textBlock(PARA, H, undefined, undefined, undefined, { width: W / H });
    expect(block.box.x1 - block.box.x0).toBeCloseTo(W, 9);
    expect(block.lines.map((l) => l.text)).toEqual(wrapLines(PARA, W / H).map((l) => l.text));
    expect(block.box.y1).toBeCloseTo((block.lines.length - 1) * 1.25 * H, 9);
  });

  for (const anchor of ['left', 'center', 'right'] as const) {
    it(`lays each line left, centred, right or justified in the box, held by its ${anchor}`, () => {
      const left = anchor === 'left' ? 0 : anchor === 'center' ? -W / 2 : -W;
      for (const align of ['left', 'center', 'right', 'justify'] as LineAlign[]) {
        const block = textBlock(PARA, H, undefined, undefined, undefined, { anchor, align, width: W / H });
        expect(block.box.x0).toBeCloseTo(left, 9);
        expect(block.align).toBe(align === 'justify' ? 'left' : align);
        for (const line of block.lines) {
          expect(line.w).toBeCloseTo(wrapWidthEm(line.text) * H, 9);
          if (align === 'justify' && line.words) {
            expect(line.words[0]).toMatchObject({ x: left, align: 'left' });
            expect(line.words.at(-1)).toMatchObject({ x: left + W, align: 'right' });
            expect(line.words.map((w) => w.text).join(' ')).toBe(line.text);
            continue;
          }
          const f = align === 'center' ? 0.5 : align === 'right' ? 1 : 0;
          expect(line.x).toBeCloseTo(left + f * W, 9);
          expect(line.words).toBeUndefined();
        }
        // Justified: every line but the last of a paragraph is spread.
        if (align === 'justify') expect(block.lines.filter((l) => l.words).length).toBe(wrapLines(PARA, W / H).filter((l) => !l.last && l.words.length > 1).length);
      }
    });
  }

  it('without a width, is the block it was: no field added to a line', () => {
    const block = textBlock('Dormitor 2\n03', H, 'box', undefined, undefined, { anchor: 'center', align: 'right' });
    for (const line of block.lines) expect(Object.keys(line).sort()).toEqual(['text', 'x', 'y']);
    expect(textBlock('Dormitor 2\n03', H)).toEqual(textBlock('Dormitor 2\n03', H, undefined, undefined, undefined, {}));
  });

  it('picks, bounds and leads from the width box', () => {
    const shape = text({ leader: { x: 30, y: 15.1 } }) as Extract<AnnotationShape, { type: 'text' }>;
    const box = textBoxOf(shape.p, shape.text, shape.height, 0, undefined, 1, undefined, undefined, wrapWidthOf(shape));
    expect(Math.max(...box.map((p) => p.x)) - Math.min(...box.map((p) => p.x))).toBeCloseTo(4, 9);
    // The leader leaves the box at its right edge, 4 m from the insertion point, not at the end of the longest typed line.
    expect(textLeaderOf(shape, 1)?.from.x).toBeCloseTo(24, 9);
  });
});

describe('on the paper', () => {
  const lineTexts = (texts: SheetText[]) => texts.map((t) => t.text);

  it('prints one label per wrapped line, a line pitch apart, as the block lays them', () => {
    const { texts } = print(text());
    const block = textBlock(PARA, 2.5, undefined, DEFAULT_TEXT_STYLE, undefined, { width: 16 });
    expect(lineTexts(texts)).toEqual(block.lines.map((l) => l.text));
    texts.forEach((t, i) => {
      expect(t.at.x).toBeCloseTo(200, 6);
      expect(t.at.y).toBeCloseTo(150 + i * 1.25 * 2.5, 6);
      expect(t.align).toBe('left');
    });
  });

  it('prints a justified line one word at a time, from the left edge to the right edge of the box', () => {
    const { texts } = print(text(), { 'o.align': 'justify' });
    const firstLine = texts.filter((t) => Math.abs(t.at.y - 150) < 1e-6);
    expect(firstLine.length).toBeGreaterThan(2);
    expect(firstLine[0]).toMatchObject({ align: 'left' });
    expect(firstLine[0].at.x).toBeCloseTo(200, 6);
    expect(firstLine.at(-1)).toMatchObject({ align: 'right' });
    expect(firstLine.at(-1)?.at.x).toBeCloseTo(240, 6);
    // The last line of each paragraph is one label, from the left.
    expect(texts.at(-1)).toMatchObject({ text: 'See detail 4.', align: 'left' });
  });

  it('turns with the text: a line or a word starts along the text\'s own direction', () => {
    const r = 0.5;
    const { texts } = print(text({ rotation: r }), { 'o.align': 'justify' });
    const flat = print(text(), { 'o.align': 'justify' }).texts;
    expect(lineTexts(texts)).toEqual(lineTexts(flat));
    // On the paper (y down, ky 1) a drawing angle r reads as r below the paper's x: each label is its flat place turned about the insertion point.
    const [c, s] = [Math.cos(r), Math.sin(r)];
    texts.forEach((t, i) => {
      const dx = flat[i].at.x - 200, dy = flat[i].at.y - 150;
      expect(t.at.x).toBeCloseTo(200 + dx * c - dy * s, 6);
      expect(t.at.y).toBeCloseTo(150 + dx * s + dy * c, 6);
      expect(t.angle).toBeCloseTo((-r * 180) / Math.PI, 6);
    });
  });

  it('breaks after the same words at any scale, a viewport\'s own included', () => {
    const at100 = lineTexts(print(text()).texts);
    expect(lineTexts(print(text({ height: 0.125, width: 2 }), {}, { scale: 50 }).texts)).toEqual(at100);
    // A viewport at 1:50 of a 1:100 view prints its annotation at the paper size it was drawn for, its width with it.
    expect(lineTexts(print(text(), {}, { scale: 50, viewScale: 100 }).texts)).toEqual(at100);
    const sized = annotationAtFactor(text() as AnnotationShape, 0.5);
    expect(sized).toMatchObject({ height: 0.125, width: 2 });
  });

  it('a text without a width prints as before (a typed line per label)', () => {
    const { width: _, ...plain } = text();
    expect(lineTexts(print(plain).texts)).toEqual(PARA.split('\n'));
  });
});

describe('in the SVG, the DXF and the PDF', () => {
  const SHEET: ProjectSheet = { id: 's', number: 'A-101', name: 'Plan', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [] };
  const DOC: ProjectDocument = { name: 'House', models: [], sheets: [SHEET], views: [] };
  const sheetOf = (texts: SheetText[]) => ({ ...sheetGraphic(SHEET, DOC, new Map()), texts });

  it('the SVG and the DXF carry the same lines as the paper, a TEXT per line (per word when justified), not an MTEXT', () => {
    for (const align of ['left', 'center', 'right', 'justify'] as const) {
      const texts = strip(print(text(), { 'o.align': align }).texts);
      const svg = exportSvg(sheetOf(texts));
      const inSvg = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
      for (const t of texts) expect(inSvg).toContain(t.text);
      const dxf = dxfText(sheetOf(texts));
      expect(dxf).not.toMatch(/\bMTEXT\b/);
      const rows = dxf.split(/\r?\n/).map((l) => l.trim());
      const entities: string[][] = [];
      for (let i = 0; i + 1 < rows.length; i += 2) {
        if (rows[i] === '0') entities.push([]);
        entities.at(-1)?.push(rows[i], rows[i + 1]);
      }
      const dxfTexts = entities.filter((e) => e[1] === 'TEXT');
      const code = (e: string[], c: string) => { for (let i = 2; i + 1 < e.length; i += 2) if (e[i] === c) return e[i + 1]; return undefined; };
      expect(dxfTexts.map((e) => code(e, '1'))).toEqual(texts.map((t) => t.text));
      dxfTexts.forEach((e, i) => {
        const t = texts[i];
        expect(code(e, '72')).toBe({ left: undefined, center: '1', right: '2' }[t.align ?? 'left']);
        const [x, y] = t.align === 'left' ? ['10', '20'] : ['11', '21'];
        expect(Number(code(e, x))).toBeCloseTo(t.at.x, 4);
        expect(Number(code(e, y))).toBeCloseTo(297 - t.at.y, 4);
      });
    }
  });

  for (const rotation of [0, 0.5]) {
    it(`the PDF prints each line where the breaker put it, as wide as it measured, turned ${rotation}`, async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const fonts = `${join(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'standard_fonts')}/`;
      const [c, s] = [Math.cos(rotation), Math.sin(rotation)];
      for (const align of ['left', 'center', 'right', 'justify'] as const) {
        const texts = print(text({ rotation }), { 'o.align': align }).texts;
        // The lines as the block lays them, 2.5 mm high in a 40 mm box: where each starts along the text and how far it reaches.
        const block = textBlock(PARA, 2.5, undefined, DEFAULT_TEXT_STYLE, undefined, { align, width: 16 });
        const f = align === 'center' ? 0.5 : align === 'right' ? 1 : 0;
        const want = block.lines.map((l) => ({ text: l.text, along: l.words ? 0 : l.x - f * (l.w ?? 0), width: l.words ? 40 : l.w ?? 0, y: l.y }));
        expect(want.some((l) => l.width === 40)).toBe(align === 'justify');
        const task = pdfjs.getDocument({ data: await exportPdf([sheetOf(texts)]), standardFontDataUrl: fonts });
        try {
          const { items } = await (await (await task.promise).getPage(1)).getTextContent();
          for (const line of want) {
            // A justified line's words are set one by one; the PDF reader joins them back into the line, which runs the whole box.
            const item = items.find((i) => 'str' in i && i.str === line.text);
            if (!item || !('transform' in item)) throw new Error(`"${line.text}" is not in the PDF`);
            const [, , , , e, g] = item.transform as number[];
            expect(Math.abs((item.width * 25.4) / 72 - line.width)).toBeLessThan(0.05);
            expect((e * 25.4) / 72).toBeCloseTo(200 + line.along * c - line.y * s, 1);
            expect(297 - (g * 25.4) / 72).toBeCloseTo(150 + line.along * s + line.y * c, 1);
          }
        } finally {
          await task.destroy();
        }
      }
    });
  }
});

describe('in the project file', () => {
  it('reads a width, leaves it out when absent, and refuses one that is not a positive number', () => {
    expect(readShape(text(), 'x')).toEqual(text());
    const { width: _, ...plain } = text();
    expect(readShape(plain, 'x')).not.toHaveProperty('width');
    expect(() => readShape(text({ width: 0 }), 'drafts/3/shape')).toThrow('drafts/3/shape.width');
    expect(() => readShape(text({ width: '4' }), 'drafts/3/shape')).toThrow('must be a positive width');
  });
});

describe('the width handle', () => {
  type TextShape = Extract<AnnotationShape, { type: 'text' }>;
  const shape = (more: Record<string, unknown> = {}) => text(more) as TextShape;
  const corners = (t: TextShape) => textBoxOf(t.p, t.text, t.height, t.rotation, undefined, 1, undefined, t.align, wrapWidthOf(t));
  /** The top left corner of the box (its top stays a text height over the insertion point however many lines), and its width. */
  const edges = (t: TextShape) => {
    const box = corners(t);
    return { left: box[3], width: Math.hypot(box[2].x - box[3].x, box[2].y - box[3].y) };
  };

  it('sits on the middle of the right edge of the box, also turned', () => {
    for (const rotation of [0, 0.5]) {
      const t = shape({ rotation });
      const box = corners(t);
      const h = wrapHandleOf(t, 1);
      expect(h.x).toBeCloseTo((box[1].x + box[2].x) / 2, 9);
      expect(h.y).toBeCloseTo((box[1].y + box[2].y) / 2, 9);
    }
  });

  it('dragged, sets the width from the left edge of the box along the text, never under a text height', () => {
    expect(wrapWidthAt(shape(), { x: 26.5, y: 99 })).toBeCloseTo(6.5, 9);
    expect(wrapWidthAt(shape({ rotation: Math.PI / 2 }), { x: 0, y: 18 })).toBeCloseTo(3, 9);
    expect(wrapWidthAt(shape(), { x: 10, y: 15 })).toBeCloseTo(0.25, 9);
    // A centred text: the left edge is half the width back from the insertion point.
    expect(wrapWidthAt(shape({ align: 'center' }), { x: 23, y: 15 })).toBeCloseTo(5, 9);
  });

  for (const align of [undefined, 'center', 'right'] as const) {
    it(`keeps the left edge of the box when the width changes or comes off, held by its ${align ?? 'left'}`, () => {
      const t = shape({ ...(align ? { align } : {}), rotation: 0.3 });
      const before = edges(t);
      const wider = withWrapWidth(t, 6);
      expect(wider.width).toBe(6);
      expect(edges(wider).left.x).toBeCloseTo(before.left.x, 9);
      expect(edges(wider).left.y).toBeCloseTo(before.left.y, 9);
      const off = withWrapWidth(wider, undefined);
      expect(off).not.toHaveProperty('width');
      expect(edges(off).left.x).toBeCloseTo(before.left.x, 9);
      expect(edges(off).width).toBeCloseTo(textBlock(PARA, 0.25).box.x1, 9);
    });
  }
});
