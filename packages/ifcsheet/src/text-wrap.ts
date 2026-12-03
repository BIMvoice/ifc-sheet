/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A text with a width wraps inside it (#978). One line breaker for the screen, the sheet, the SVG, the PDF and the DXF, so they all
 * break a paragraph after the same words: it measures by the advances of Inter, the face the PDF prints sans text in
 * (`text-advance-inter.ts`), and by the width table for the other faces (`tableWidthEm`), never by a browser.
 *
 * Lines break between words, never inside one and never with a hyphen; a word longer than the width stands on a line of its own and
 * runs past it. A line break typed in the text starts a new paragraph. Spaces between words count as one.
 *
 * Justified lines spread their spaces so the line fills the width, except the last line of each paragraph, which lies left.
 */

import { TEXT_ALIGNS, type AnnotationShape, type TextAlign } from './draft-types.js';
import { tableWidthEm, type TextFace } from './text-advance.js';
import { INTER_BOLD, INTER_CHARS, INTER_REGULAR, INTER_UNITS } from './text-advance-inter.js';

/** How the lines of a text lie in its block: aligned (#977), or justified in its width (#978). */
export const LINE_ALIGNS = [...TEXT_ALIGNS, 'justify'] as const;
export type LineAlign = (typeof LINE_ALIGNS)[number];
export const asLineAlign = (v: unknown): LineAlign | undefined => ((LINE_ALIGNS as readonly unknown[]).includes(v) ? (v as LineAlign) : undefined);

/** The point of the block a text's insertion point is, for the way its lines lie: a justified text is held by its left. */
export const anchorAlign = (align: LineAlign | undefined): TextAlign | undefined => (align === 'justify' ? 'left' : align);

const INDEX = new Map<string, number>([...INTER_CHARS].map((c, i) => [c, i]));

/** The width of `line` in text heights, as the line breaker measures it: Inter's advances for sans (bold or not), the table otherwise. */
export function wrapWidthEm(line: string, face: TextFace = {}): number {
  if ((face.font ?? 'sans') !== 'sans') return tableWidthEm(line, face);
  const advances = face.bold ? INTER_BOLD : INTER_REGULAR;
  let w = 0;
  for (const c of line) {
    const i = INDEX.get(c);
    w += i === undefined ? tableWidthEm(c, face) : advances[i] / INTER_UNITS;
  }
  return w;
}

/** A word of a wrapped line: its start from the line's start and its width, in text heights. */
export interface WrapWord {
  text: string;
  x: number;
  width: number;
}

export interface WrapLine {
  text: string;
  /** In text heights, by `wrapWidthEm`. */
  width: number;
  words: WrapWord[];
  /** The last line of its paragraph, which a justified text leaves unspread. */
  last: boolean;
}

/** `text` broken into lines no wider than `width` text heights where the words allow, in `face`. */
export function wrapLines(text: string, width: number, face: TextFace = {}): WrapLine[] {
  const space = wrapWidthEm(' ', face);
  const out: WrapLine[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(' ').filter((w) => w !== '').map((w) => ({ text: w, width: wrapWidthEm(w, face) }));
    if (words.length === 0) {
      out.push({ text: '', width: 0, words: [], last: true });
      continue;
    }
    let line: WrapWord[] = [];
    let reach = 0;
    const flush = (last: boolean) => out.push({ text: line.map((w) => w.text).join(' '), width: reach, words: line, last });
    for (const word of words) {
      const x = line.length ? reach + space : 0;
      // A hair of slack, so a line measured to exactly the width is not broken by rounding.
      if (line.length && x + word.width > width + 1e-9) {
        flush(false);
        line = [];
        reach = 0;
        line.push({ ...word, x: 0 });
        reach = word.width;
        continue;
      }
      line.push({ ...word, x });
      reach = x + word.width;
    }
    flush(true);
  }
  return out;
}

/** Where the words of a justified line start, in text heights from the line's start: spread to fill `width`; null for a line left as it is. */
export function justifiedWords(line: WrapLine, width: number): WrapWord[] | null {
  if (line.last || line.words.length < 2 || line.width >= width) return null;
  const inked = line.words.reduce((s, w) => s + w.width, 0);
  const gap = (width - inked) / (line.words.length - 1);
  let x = 0;
  return line.words.map((w) => {
    const at = { ...w, x };
    x += w.width + gap;
    return at;
  });
}

/** The width a text shape wraps in, in its text heights; undefined for a text without one (it does not wrap). */
export function wrapWidthOf(shape: Extract<AnnotationShape, { type: 'text' }>): number | undefined {
  return shape.width !== undefined && shape.width > 0 && shape.height > 0 ? shape.width / shape.height : undefined;
}
