/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The status a set is sent out with ("Preliminary", "For tender", "For construction"), printed on every sheet in a box beside
 * the title block (`ProjectDocument.sheetStatus`). One value for the project, in the words of the person who set it: it is what
 * the reader of the paper may do with it, so it stands where a print is folded and not in a drawing.
 *
 * The box is one layout: the app's sheet (SVG) and the engine's (`sheetGraphic`, so the PDF and the DXF) both draw it from here.
 * It takes room no drawing has: the strip beside a title block across the bottom, the column above one down the right. An upright
 * A4 has neither, and there the words stand in the paper's top margin, over the frame line.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import type { ProjectSheet } from './document.js';
import { penTags } from './dxf-pen-tags.js';
import { frameOf, frameRect, titleBlockRect, type Rect } from './sheet-frame.js';
import type { SheetText } from './sheet-graphic.js';
import { sheetNoteLines } from './sheet-notes.js';
import type { SheetStroke } from './sheet-stroke.js';
import { textWidthEm, truncateToWidth } from './text-width.js';
import { paperOf } from './viewport-fit.js';

/** The longest status, in characters: more is a note, not a status. */
export const SHEET_STATUS_MAX = 40;
/** The line of the box round the status, paper mm. */
export const SHEET_STATUS_LINE_MM = 0.5;

/** Text height, paper mm: as large as fits between these, and never below `SMALLEST_MM`. */
const SIZE_MM = { largest: 5, smallest: 3.5 } as const;
const SMALLEST_MM = 2.5;
/** Between the box and the title block, and between the box and its words, paper mm. */
const GAP_MM = 5;
const PAD_MM = 2.5;
/** The widest the box gets, and the narrowest room it is put in, paper mm. */
const WIDEST_MM = 100;
const NARROWEST_MM = 40;
const LINE_HEIGHT = 1.3;

/** A status out of a file, a field or a command line: one line of text, its spaces single; undefined when it is empty or no text. */
export function readSheetStatus(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return [...value.replace(/\s+/g, ' ').trim()].slice(0, SHEET_STATUS_MAX).join('').trim() || undefined;
}

export interface SheetStatusLayout {
  /** The box round the words, paper mm; absent where they stand in the margin. */
  box?: Rect;
  /** The words, each line centred on `at` (its baseline), bold. */
  lines: { at: Point2D; text: string; size: number }[];
}

/** `text` in two lines as even as its words allow; one line when it is one word. */
function halves(text: string): string[] {
  const words = text.split(' ');
  if (words.length < 2) return [text];
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  const widest = (lines: string[]): number => Math.max(...lines.map((l) => textWidthEm(l, true)));
  return splits.reduce((best, s) => (widest(s) < widest(best) ? s : best));
}

/** The lines and text height `text` is set in to be at most `width` wide: one line while it is readable, then two, then smaller, then cut. */
function setIn(text: string, width: number): { lines: string[]; size: number } {
  const fits = (lines: string[]): number => width / Math.max(...lines.map((l) => textWidthEm(l, true)));
  if (fits([text]) >= SIZE_MM.smallest) return { lines: [text], size: Math.min(SIZE_MM.largest, fits([text])) };
  const lines = halves(text);
  const size = Math.min(SIZE_MM.largest, Math.max(SMALLEST_MM, fits(lines)));
  return { lines: lines.map((l) => (textWidthEm(l, true) * size <= width + 1e-6 ? l : truncateToWidth(l, width / size, true))), size };
}

/** Where `status` stands on `sheet`; null when there is none. */
export function sheetStatusLayout(sheet: Pick<ProjectSheet, 'paper' | 'orientation' | 'frame'>, status: string | undefined): SheetStatusLayout | null {
  const text = readSheetStatus(status);
  if (!text) return null;
  const paper = paperOf(sheet as ProjectSheet), frame = frameOf(sheet);
  const f = frameRect(paper, frame), block = titleBlockRect(paper, frame);
  const strip = frame.titleBlock === 'right';
  const room = strip ? block.w - 2 : Math.min(WIDEST_MM, block.x - GAP_MM - (f.x + GAP_MM));
  if (room >= NARROWEST_MM) {
    const { lines, size } = setIn(text, room - 2 * PAD_MM);
    const w = strip ? room : Math.max(...lines.map((l) => textWidthEm(l, true))) * size + 2 * PAD_MM;
    const h = lines.length * size * LINE_HEIGHT + 2 * PAD_MM;
    const x = strip ? block.x + 1 : block.x - GAP_MM - w;
    const y = strip ? block.y - GAP_MM - h : block.y + GAP_MM;
    // A strip as high as the frame leaves no column above it.
    if (y >= f.y) return { box: { x, y, w, h }, lines: lines.map((line, i) => ({ at: { x: x + w / 2, y: y + PAD_MM + (i + 0.8) * size * LINE_HEIGHT }, text: line, size })) };
  }
  // No free room beside the title block: one line over the frame's top line, in the margin (inside the frame when the margin is too thin for it).
  const width = f.w / 2, size = Math.min(SIZE_MM.smallest, Math.max(SMALLEST_MM, width / textWidthEm(text, true)));
  const y = f.y >= size + 2 ? f.y - 1.5 : f.y + size + 1;
  return { lines: [{ at: { x: f.x + f.w - (textWidthEm(text, true) * size) / 2, y }, text, size }] };
}

/** What a sheet prints of itself beside its title block, as the engine's shapes: its notes (`sheetNoteLines`) and the set's status. */
export function sheetOwnMarks(sheet: ProjectSheet, status: string | undefined): { texts: SheetText[]; strokes: SheetStroke[] } {
  const texts = sheetNoteLines(sheet).map(({ at, text, size }): SheetText => ({ at, text, size, layer: 'VIEWPORT-LABELS' }));
  const layout = sheetStatusLayout(sheet, status);
  if (!layout) return { texts, strokes: [] };
  const { box } = layout;
  return {
    texts: [...texts, ...layout.lines.map((l): SheetText => ({ ...l, align: 'center', bold: true, layer: 'VIEWPORT-LABELS' }))],
    strokes: box ? [{ colour: '#000000', width: SHEET_STATUS_LINE_MM, dxf: penTags('VIEWPORT-LABELS', SHEET_STATUS_LINE_MM), runs: [[
      { x: box.x, y: box.y }, { x: box.x + box.w, y: box.y }, { x: box.x + box.w, y: box.y + box.h }, { x: box.x, y: box.y + box.h }, { x: box.x, y: box.y },
    ]] }] : [],
  };
}
