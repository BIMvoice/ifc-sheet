/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The block a text shape draws: its lines (a line break in the text starts a new line) and the frame around them, in the text's own
 * frame: origin at the first line's baseline start, x along the text, y down the page. One layout for the drawing, the picking box
 * and the bounds, so they agree; the app's sheet and the engine's PDF (#479) draw a text's frame from it.
 */

import type { TextAlign, TextFrame } from './draft-types.js';
import { alignFactor } from './text-align.js';
import { tableWidthEm, type TextFace } from './text-advance.js';
import { justifiedWords, wrapLines, type LineAlign } from './text-wrap.js';

/** Line pitch, in text heights. */
export const LINE_PITCH = 1.25;
/** The text box a text is picked and bounded by: from one height above the first baseline (the anchor is its corner). */
const BOX_ASCENT = 1;
/** Where the glyphs of a line reach, for centring the frame round them. */
export const GLYPH_ASCENT = 0.72;
export const GLYPH_DESCENT = 0.22;
/** Space between the text and its frame, in text heights: the same on all four sides. */
const PAD = 0.5;

export const textLines = (text: string): string[] => text.split('\n');

export type FrameShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; radius: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  /** A closed outline through its corners, in order (the hexagon, #924); the first corner is not repeated. */
  | { kind: 'polygon'; points: { x: number; y: number }[] };

/**
 * How far a hexagon's left and right points stand out from its flat top and bottom, for a hexagon `h` high: its slanted
 * sides at 60 degrees to the text, so a short tag's is regular (#924). The leader of a hexagon starts on these sides.
 */
export const hexagonInset = (h: number): number => h / (2 * Math.sqrt(3));

/** The hexagon round a padded text box `outer`: regular round a short tag (`round`), else as high as the box, its points beyond the text's ends. */
function hexagonOf(outer: { x0: number; y0: number; x1: number; y1: number }, round: boolean): { x: number; y: number }[] {
  const w = outer.x1 - outer.x0, h = outer.y1 - outer.y0;
  const cx = (outer.x0 + outer.x1) / 2, cy = (outer.y0 + outer.y1) / 2;
  // Regular: the circumradius that keeps the box's corners inside its flat sides and its slanted ones.
  const r = Math.max(h / Math.sqrt(3), w / 2 + hexagonInset(h));
  const [half, k, top] = round ? [r / 2, r / 2, (Math.sqrt(3) / 2) * r] : [w / 2, hexagonInset(h), h / 2];
  return [
    { x: cx - half - k, y: cy }, { x: cx - half, y: cy - top }, { x: cx + half, y: cy - top },
    { x: cx + half + k, y: cy }, { x: cx + half, y: cy + top }, { x: cx - half, y: cy + top },
  ];
}

/** A word of a justified line (#978), set on its own: from `x` (`left`), or up to it (`right`, the last word, so the line ends flush). */
export interface BlockWord {
  text: string;
  x: number;
  /** Its width by the line breaker (`wrapWidthEm`), in the block's units. */
  w: number;
  align: 'left' | 'right';
}

/** A line of the block. A wrapped one (#978) also says how wide the line breaker measured it, `w`, and a justified one gives its `words`. */
export interface BlockLine {
  text: string;
  x: number;
  y: number;
  w?: number;
  words?: BlockWord[];
}

export interface TextBlock {
  lines: BlockLine[];
  /** How every line lies about its `x` (#977): from it, about it, up to it. */
  align: TextAlign;
  /** The text without its frame. */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** The outline to draw, and the box that holds it: the text box itself without a frame. */
  frame: FrameShape | null;
  outer: { x0: number; y0: number; x1: number; y1: number };
}

/**
 * How a block is aligned (#977): `anchor` is the point of the block its origin is, `align` how its lines lie in it. Both left when
 * absent. With a `width` (in text heights) the text wraps in it and the block is that wide (#978); justified lines fill it.
 */
export interface BlockAlign {
  anchor?: TextAlign;
  align?: LineAlign;
  width?: number;
}

/** The lines of a text wrapped in `width` (block units) for a block whose left is `left`, as `align` lays them (#978). */
function wrappedLines(text: string, height: number, width: number, face: TextFace | undefined, left: number, align: LineAlign): BlockLine[] {
  return wrapLines(text, width / height, face).map((line, i) => {
    const y = i * LINE_PITCH * height;
    const words = align === 'justify' ? justifiedWords(line, width / height) : null;
    if (words) {
      const last = words.length - 1;
      return {
        text: line.text, x: left, y, w: line.width * height,
        words: words.map((word, j) => (j === last ? { text: word.text, x: left + width, w: word.width * height, align: 'right' as const } : { text: word.text, x: left + word.x * height, w: word.width * height, align: 'left' as const })),
      };
    }
    const along = align === 'justify' ? 'left' : align;
    return { text: line.text, x: left + alignFactor(along) * width, y, w: line.width * height };
  });
}

/** `face` is the font the text is drawn in; `widthOf` measures a line of it in text heights (the app's browser measurer; the table, `tableWidthEm`, without one). */
export function textBlock(text: string, height: number, frame?: TextFrame, face?: TextFace, widthOf: (line: string, face?: TextFace) => number = tableWidthEm, aligned: BlockAlign = {}): TextBlock {
  const anchor = aligned.anchor ?? 'left', lie = aligned.align ?? 'left';
  const wrap = aligned.width !== undefined && aligned.width > 0 ? aligned.width * height : undefined;
  const lines = wrap === undefined ? textLines(text) : null;
  const width = wrap ?? Math.max(0.5, ...(lines ?? []).map((l) => widthOf(l, face))) * height;
  const left = anchor === 'left' ? 0 : -alignFactor(anchor) * width;
  // A justified line lies from the left, and so does the last line of a paragraph; the words of a spread one say where they go.
  const align: TextAlign = lie === 'justify' ? 'left' : lie;
  // Aligned as it is anchored, a line lies about the insertion point itself, so it is there to the digit whatever measures the width.
  const x = align === anchor ? 0 : left + alignFactor(align) * width;
  const placed: BlockLine[] = lines ? lines.map((t, i) => ({ text: t, x, y: i * LINE_PITCH * height })) : wrappedLines(text, height, width, face, left, lie);
  const last = (placed.length - 1) * LINE_PITCH * height;
  const box = { x0: left, y0: -BOX_ASCENT * height, x1: left + width, y1: last };
  if (!frame) return { lines: placed, align, box, frame: null, outer: box };
  const pad = PAD * height;
  const outer = { x0: box.x0 - pad, y0: -GLYPH_ASCENT * height - pad, x1: box.x1 + pad, y1: last + GLYPH_DESCENT * height + pad };
  const w = outer.x1 - outer.x0, h = outer.y1 - outer.y0;
  // A short tag is round (a circle, a regular hexagon); a longer bubble an ellipse with the same proportions, a longer hexagon as high as the text.
  const round = w <= 3 * height;
  if (frame === 'bubble' || frame === 'circle') {
    // A circle stays a circle however long its text (#924).
    const cx = (outer.x0 + outer.x1) / 2, cy = (outer.y0 + outer.y1) / 2;
    const r = Math.hypot(w, h) / 2;
    const circle = round || frame === 'circle';
    const rx = circle ? r : (w / 2) * Math.SQRT2, ry = circle ? r : (h / 2) * Math.SQRT2;
    return { lines: placed, align, box, frame: { kind: 'ellipse', cx, cy, rx, ry }, outer: { x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry } };
  }
  if (frame === 'hexagon') {
    const points = hexagonOf(outer, round);
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    return { lines: placed, align, box, frame: { kind: 'polygon', points }, outer: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } };
  }
  return { lines: placed, align, box, frame: { kind: 'rect', x: outer.x0, y: outer.y0, w, h, radius: frame === 'rounded' ? Math.min(w, h) * 0.25 : 0 }, outer };
}
