/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rules of the drawing check (#994), each over one printed sheet: what the sheet's texts and strokes do to each other and to the
 * drawings, the frame and the title block. A rule returns its faults unsorted; `checkDrawings` sorts them. The texts and strokes of a
 * drafted entity carry its id, view and kind (`SheetRef`), which is what tells "the same entity" from "another one".
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import { RectIndex } from './labels/rect-index.js';
import type { SheetGraphic, SheetText } from './sheet-graphic.js';
import type { SheetStroke } from './sheet-stroke.js';
import { boxCentre, boxOfPoints, boxesMeet, frameCorners, polygonsMeet, segmentMeetsFrame, segmentMeetsRect, shrunk, textFrame, TOUCH_MM, type TextFrame } from './drawing-check-geometry.js';
import type { DrawingFaultItem, FoundFault } from './drawing-check-types.js';
import type { PaperBox } from './title-clear.js';

/** A printed text with what the rules ask of it. */
export interface TextEntry {
  text: SheetText;
  frame: TextFrame;
  corners: Point2D[];
  box: PaperBox;
  /** Part of the title block, whose fit `ifcsheet check --project` reports (`projectTitleBlockMisfits`). */
  titleBlock: boolean;
}

export interface SheetScene {
  sheet: SheetGraphic;
  texts: TextEntry[];
  strokes: readonly SheetStroke[];
  /** The frame line's box, and the box of the title block inside it (absent: the sheet draws none). */
  frame: PaperBox | null;
  titleBlock: PaperBox | null;
}

export const itemOfText = (t: SheetText): DrawingFaultItem => ({
  what: 'text', text: t.text,
  ...(t.ref ? { entity: t.ref.entity, viewId: t.ref.viewId, shape: t.ref.kind, ...(t.ref.part ? { part: t.ref.part } : {}) } : {}),
});

export const itemOfStroke = (s: SheetStroke): DrawingFaultItem => ({
  what: 'stroke',
  ...(s.ref ? { entity: s.ref.entity, viewId: s.ref.viewId, shape: s.ref.kind, ...(s.ref.part ? { part: s.ref.part } : {}) } : {}),
});

/** A text a drafted entity prints, other than a symbol or a hatch (which are drawings, not annotation). */
const annotation = (t: SheetText): boolean => t.ref !== undefined && t.ref.kind !== 'symbol' && t.ref.kind !== 'hatch';

const rounded = (v: number): number => Math.round(v * 100) / 100 + 0;
const roundBox = (b: PaperBox): PaperBox => ({ x0: rounded(b.x0), y0: rounded(b.y0), x1: rounded(b.x1), y1: rounded(b.y1) });
const roundPoint = (p: Point2D): Point2D => ({ x: rounded(p.x), y: rounded(p.y) });
const found = (kind: FoundFault['kind'], box: PaperBox, items: DrawingFaultItem[], value?: number): FoundFault => ({
  kind, box: roundBox(box), at: roundPoint(boxCentre(box)), items, ...(value !== undefined ? { value: rounded(value) } : {}),
});

export function entryOf(text: SheetText): TextEntry {
  const frame = textFrame(text);
  const corners = frameCorners(frame);
  return { text, frame, corners, box: boxOfPoints(corners), titleBlock: text.layer === 'TITLEBLOCK' };
}

const intersection = (a: PaperBox, b: PaperBox): PaperBox => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });

/** Two texts over each other, other than two of one drafted entity (a text of several lines, a dimension's figure). */
export function textOverText({ texts }: SheetScene): FoundFault[] {
  const index = new RectIndex<number>(5);
  const own = texts.filter((e) => !e.titleBlock);
  own.forEach((e, i) => index.add(e.box, i));
  const out: FoundFault[] = [];
  own.forEach((a, i) => index.query(a.box, (_, j) => {
    if (j <= i) return;
    const b = own[j];
    if (a.text.ref && b.text.ref && a.text.ref.entity === b.text.ref.entity) return;
    if (polygonsMeet(a.corners, b.corners)) out.push(found('text-over-text', intersection(a.box, b.box), [itemOfText(a.text), itemOfText(b.text)]));
  }));
  return out;
}

/** An annotation text over a dimension's line, extension line or tick that is another entity's. */
export function textOverDimensionLine(scene: SheetScene): FoundFault[] {
  return textOverStrokes(scene, 'text-over-dimension-line', (s) => s.ref?.kind === 'dimension' && s.ref.part !== undefined);
}

/** An annotation text over the line, the triangle or the thin line to its point of a level mark that is another entity's. */
export function textOverLevelLine(scene: SheetScene): FoundFault[] {
  return textOverStrokes(scene, 'text-over-level-line', (s) => s.ref?.kind === 'level');
}

function textOverStrokes({ texts, strokes }: SheetScene, kind: FoundFault['kind'], of: (s: SheetStroke) => boolean): FoundFault[] {
  const index = new RectIndex<{ a: Point2D; b: Point2D; stroke: SheetStroke }>(5);
  for (const stroke of strokes) {
    if (!of(stroke)) continue;
    for (const run of stroke.runs) for (let i = 0; i < Math.max(run.length - 1, 1); i++) {
      const [a, b] = [run[i], run[i + 1] ?? run[i]];
      index.add(boxOfPoints([a, b]), { a, b, stroke });
    }
  }
  const out: FoundFault[] = [];
  for (const e of texts) {
    if (e.titleBlock || !annotation(e.text)) continue;
    const hit = new Map<string, SheetStroke>();
    index.query(e.box, (_, s) => {
      if (s.stroke.ref!.entity !== e.text.ref!.entity && !hit.has(s.stroke.ref!.entity) && segmentMeetsFrame(s.a, s.b, e.frame)) hit.set(s.stroke.ref!.entity, s.stroke);
    });
    for (const stroke of hit.values()) out.push(found(kind, e.box, [itemOfText(e.text), itemOfStroke(stroke)]));
  }
  return out;
}

/** An annotation text over the outline of a cut face (a wall's, a slab's). */
export function textOverCut({ texts, sheet }: SheetScene): FoundFault[] {
  const marked = texts.filter((e) => !e.titleBlock && annotation(e.text));
  if (marked.length === 0 || sheet.cut.length === 0) return [];
  const index = new RectIndex<{ a: Point2D; b: Point2D }>(5);
  for (const run of sheet.cut) for (let i = 1; i < run.length; i++) index.add(boxOfPoints([run[i - 1], run[i]]), { a: run[i - 1], b: run[i] });
  const out: FoundFault[] = [];
  for (const e of marked) {
    let hit = false;
    index.query(e.box, (_, s) => (hit = segmentMeetsFrame(s.a, s.b, e.frame)));
    if (hit) out.push(found('text-over-cut', e.box, [itemOfText(e.text), { what: 'cut' }]));
  }
  return out;
}

/** The drawing of one view with the annotation of another over it (the viewport boxes are each drawing's room, `viewports`). */
export function overNeighbourDrawing({ texts, strokes, sheet }: SheetScene): FoundFault[] {
  const rooms = sheet.viewports.map((v) => ({ viewId: v.viewId, box: { x0: v.box.x, y0: v.box.y, x1: v.box.x + v.box.w, y1: v.box.y + v.box.h } }));
  if (rooms.length < 2) return [];
  const out: FoundFault[] = [];
  const seen = new Set<string>();
  const report = (entity: string, room: (typeof rooms)[number], box: PaperBox, item: DrawingFaultItem): void => {
    const key = `${entity}|${room.viewId}|${room.box.x0}|${room.box.y0}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(found('over-neighbour-drawing', intersection(box, room.box), [item, { what: 'viewport', viewId: room.viewId }]));
  };
  for (const e of texts) {
    const ref = e.text.ref;
    if (!ref || !annotation(e.text)) continue;
    for (const room of rooms) if (room.viewId !== ref.viewId && boxesMeet(e.box, room.box) && polygonsMeet(e.corners, rectCorners(room.box))) report(ref.entity, room, e.box, itemOfText(e.text));
  }
  for (const s of strokes) {
    const ref = s.ref;
    if (!ref || ref.kind === 'symbol' || ref.kind === 'hatch') continue;
    for (const room of rooms) {
      if (room.viewId === ref.viewId) continue;
      const inside = shrunk(room.box, TOUCH_MM);
      const hit = s.runs.find((run) => run.some((p, i) => segmentMeetsRect(p, run[i + 1] ?? p, inside)));
      if (hit) report(ref.entity, room, boxOfPoints(hit), itemOfStroke(s));
    }
  }
  return out;
}

const rectCorners = (b: PaperBox): Point2D[] => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];

/** Anything printed past the frame line (the title block's own texts included). */
export function outsideFrame({ texts, strokes, frame }: SheetScene): FoundFault[] {
  if (!frame) return [];
  const out = (b: PaperBox): boolean => b.x0 < frame.x0 - 0.01 || b.y0 < frame.y0 - 0.01 || b.x1 > frame.x1 + 0.01 || b.y1 > frame.y1 + 0.01;
  const found_: FoundFault[] = [];
  for (const e of texts) if (out(e.box)) found_.push(found('outside-frame', e.box, [itemOfText(e.text)]));
  for (const s of strokes) {
    const past = s.runs.filter((run) => run.length > 0 && out(boxOfPoints(run)));
    if (past.length > 0) found_.push(found('outside-frame', boxOfPoints(past.flat()), [itemOfStroke(s)]));
  }
  return found_;
}

/** Annotation printed over the title block (the title block's own texts are its own). */
export function overTitleBlock({ texts, strokes, titleBlock }: SheetScene): FoundFault[] {
  if (!titleBlock) return [];
  const inner = shrunk(titleBlock, TOUCH_MM);
  const out: FoundFault[] = [];
  for (const e of texts) if (!e.titleBlock && boxesMeet(e.box, inner) && polygonsMeet(e.corners, rectCorners(inner))) out.push(found('over-title-block', intersection(e.box, titleBlock), [itemOfText(e.text)]));
  for (const s of strokes) {
    const hit = s.runs.filter((run) => run.some((p, i) => segmentMeetsRect(p, run[i + 1] ?? p, inner)));
    if (hit.length > 0) out.push(found('over-title-block', intersection(boxOfPoints(hit.flat()), titleBlock), [itemOfStroke(s)]));
  }
  return out;
}

/** The ticks of a dimension or the triangle of a level mark printed without the figure that goes with them. */
export function markWithoutFigure({ texts, strokes }: SheetScene): FoundFault[] {
  const figured = new Set(texts.flatMap((e) => (e.text.ref && e.text.text.trim() !== '' ? [e.text.ref.entity] : [])));
  const bare = new Map<string, SheetStroke[]>();
  for (const s of strokes) {
    if (!s.ref || (s.ref.kind !== 'dimension' && s.ref.kind !== 'level') || figured.has(s.ref.entity)) continue;
    bare.set(s.ref.entity, [...(bare.get(s.ref.entity) ?? []), s]);
  }
  return [...bare.values()].map((list) => found('mark-without-figure', boxOfPoints(list.flatMap((s) => s.runs.flat())), list.map(itemOfStroke).slice(0, 1)));
}

/** A dimension figure moved so far from its line that its leader is longer than `maxMm`. */
export function longLeader({ texts }: SheetScene, maxMm: number): FoundFault[] {
  return texts.flatMap((e) => (e.text.ref?.leaderMm !== undefined && e.text.ref.leaderMm > maxMm ? [found('long-leader', e.box, [itemOfText(e.text)], e.text.ref.leaderMm)] : []));
}

/** A text smaller than `minMm` on the paper (the title block's are checked by `projectTitleBlockMisfits`). */
export function textTooSmall({ texts }: SheetScene, minMm: number): FoundFault[] {
  return texts.flatMap((e) => (!e.titleBlock && e.text.text.trim() !== '' && e.text.size < minMm - 1e-9 ? [found('text-too-small', e.box, [itemOfText(e.text)], e.text.size)] : []));
}
