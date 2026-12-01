/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Room for what "Annotate the set" places: the layout spaces the drawings of a sheet by the building, and a dimension chain or a row of
 * level marks stands beside it, so on a sheet of two drawings the annotation of one ran into the other. The drawings of such a sheet are
 * moved apart, and the row moved up or down, by what their annotation measures on the paper; a scale or a paper is never changed. A
 * sheet that already has the room is left as it is, and so is one a person arranged: only a sheet that stands as the layout left it
 * (`sheetIsAsLaid`), or as an earlier annotation moved it, is moved. Where the annotation does not fit the drawing area the sheet says
 * so (`TightSheet`): the drawings of the row are spread over the whole of it, and the annotation overlaps by what is missing.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { ProjectDocument, ProjectSheet, SheetViewport } from './document.js';
import type { DraftEntity } from './draft-types.js';
import { GAP_MM, TITLE_ROOM_MM, drawingArea, placeViewports, viewExtent, type ModelExtent } from './drawing-set.js';
import { viewportAnnotations, type SheetAnnotations } from './sheet-annotations.js';
import { crossRefAnnotations } from './sheet-cross-refs.js';
import { membersOf, sheetIsAsLaid } from './sheet-relayout.js';
import { printedPaperBoxes, type PaperBox } from './title-clear.js';
import { paperSigns, unionBox, viewportRoom } from './viewport-room.js';

/** Paper millimetres kept between the annotation of one drawing and the next drawing, where there is no room for the layout's own gap. */
export const ANNOTATION_CLEAR_MM = 5;
/** Paper millimetres a view's title takes under annotation that reaches below its drawing (`titleDrop`). */
const TITLE_UNDER_MM = 6;
/** Closer than this (mm on the paper) is the same place. */
const SAME_PLACE_MM = 0.5;

/** A sheet whose annotation is larger than its drawing area: what it needs and what there is, paper mm. */
export interface TightSheet {
  sheet: string;
  direction: 'across' | 'up';
  need: number;
  room: number;
}

export interface AnnotationLayoutInput {
  document: Pick<ProjectDocument, 'sheets' | 'views'>;
  extent: ModelExtent;
  /** The drawing of each view, by view id. */
  drawings: ReadonlyMap<string, Drawing2D>;
  /** What the sheets print the drafts with, the drafts after the run. */
  annotations: SheetAnnotations;
  /** The drafts before the run. */
  before: readonly DraftEntity[];
}

/** What `vp` fills on the paper: the room of its drawing, its drafts, the reference marks round it and its title. */
function filled(vp: SheetViewport, sheet: ProjectSheet, input: AnnotationLayoutInput, annotations: SheetAnnotations): PaperBox | null {
  const view = input.document.views.find((v) => v.id === vp.viewId);
  const drawing = input.drawings.get(vp.viewId);
  const { box, at, notedBox } = viewportRoom(vp, view, drawing, input.extent, annotations);
  if (!box) return null;
  const boxes: PaperBox[] = [{ x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h }];
  if (notedBox) boxes.push(notedBox);
  const refs = drawing && at ? crossRefAnnotations(annotations, { doc: input.document, vp, drawing, symbols: undefined, locale: annotations.locale, extent: input.extent }) : null;
  if (refs && drawing && at) {
    const { plane } = drawing.config;
    boxes.push(...printedPaperBoxes(viewportAnnotations({ view, vp, at, frame: paperSigns(plane.axis), box: null, plane }, refs)));
  }
  const all = unionBox(boxes);
  return all && { ...all, y1: Math.max(box.y + box.h + TITLE_ROOM_MM, all.y1 + TITLE_UNDER_MM) };
}

type Span = { lo: number; hi: number };

/** `spans` in their order along a line from `lo` to `hi`, each with the shift that puts it there: the layout's gap where it fits, at least the clear one. */
function apart(spans: readonly Span[], lo: number, hi: number): { shifts: number[]; need: number } {
  const size = spans.reduce((sum, s) => sum + s.hi - s.lo, 0);
  const gaps = spans.length - 1;
  const need = size + ANNOTATION_CLEAR_MM * gaps;
  if (need > hi - lo && gaps === 0) return { shifts: [0], need };
  // Too long for the area: the line fills it from end to end and the annotations overlap by what is missing, the least there can be.
  // Otherwise what is left over is shared between the drawings and the two ends, up to the layout's own gap.
  const gap = gaps > 0 ? Math.min(GAP_MM, (hi - lo - size) / gaps, Math.max(ANNOTATION_CLEAR_MM, (hi - lo - size) / (gaps + 2))) : 0;
  let from = lo + (hi - lo - size - gap * gaps) / 2;
  return { shifts: spans.map((s) => {
    const shift = from - s.lo;
    from += s.hi - s.lo + gap;
    return shift;
  }), need };
}

/** Whether `spans` stand clear of each other and inside `lo`..`hi` as they are. */
const clear = (spans: readonly Span[], lo: number, hi: number): boolean =>
  spans.every((s, i) => s.lo >= lo - SAME_PLACE_MM && s.hi <= hi + SAME_PLACE_MM && (i === 0 || s.lo - spans[i - 1].hi >= ANNOTATION_CLEAR_MM - SAME_PLACE_MM));

/** The one shift that puts all of `spans` inside `lo`..`hi`: the drawings of a row keep their levels in line. */
function together(spans: readonly Span[], lo: number, hi: number): { shift: number; need: number } {
  const [from, to] = [Math.min(...spans.map((s) => s.lo)), Math.max(...spans.map((s) => s.hi))];
  const need = to - from;
  if (need > hi - lo) return { shift: 0, need };
  return { shift: from < lo ? lo - from : to > hi ? hi - to : 0, need };
}

/** `sheet`, standing as the layout left it, with room for what `drafts` print. */
function spaced(sheet: ProjectSheet, input: AnnotationLayoutInput, drafts: readonly DraftEntity[]): { sheet: ProjectSheet; tight: TightSheet[] } {
  const vps = sheet.viewports ?? [];
  if (!drafts.some((d) => vps.some((vp) => vp.viewId === d.viewId))) return { sheet, tight: [] };
  const annotations = { ...input.annotations, drafts };
  const boxes = vps.map((vp) => filled(vp, sheet, input, annotations));
  if (boxes.some((b) => b === null)) return { sheet, tight: [] };
  const area = drawingArea(sheet);
  const xs = boxes.map((b): Span => ({ lo: b!.x0, hi: b!.x1 }));
  const ys = boxes.map((b): Span => ({ lo: b!.y0, hi: b!.y1 }));
  const [x, y] = [{ lo: area.x, hi: area.x + area.w }, { lo: area.y, hi: area.y + area.h }];
  // The drawings stand in a row on a landscape area and in a column on a portrait one, as `placeViewports` puts them.
  const column = area.h > area.w;
  const [along, alongArea, cross, crossArea] = column ? [ys, y, xs, x] : [xs, x, ys, y];
  const tight: TightSheet[] = [];
  const tell = (direction: TightSheet['direction'], need: number, room: Span): void => {
    if (need > room.hi - room.lo + SAME_PLACE_MM) tight.push({ sheet: sheet.number, direction, need, room: room.hi - room.lo });
  };
  const row = clear(along, alongArea.lo, alongArea.hi) ? { shifts: along.map(() => 0), need: 0 } : apart(along, alongArea.lo, alongArea.hi);
  tell(column ? 'up' : 'across', row.need, alongArea);
  const side = together(cross, crossArea.lo, crossArea.hi);
  tell(column ? 'across' : 'up', side.need, crossArea);
  if (side.shift === 0 && row.shifts.every((s) => s === 0)) return { sheet, tight };
  const viewports = vps.map((vp, i) => (column ? { ...vp, x: vp.x + side.shift, y: vp.y + row.shifts[i] } : { ...vp, x: vp.x + row.shifts[i], y: vp.y + side.shift }));
  return { sheet: { ...sheet, viewports }, tight };
}

const samePlaces = (a: ProjectSheet, b: ProjectSheet): boolean =>
  (a.viewports ?? []).every((vp, i) => Math.abs(vp.x - (b.viewports ?? [])[i].x) <= SAME_PLACE_MM && Math.abs(vp.y - (b.viewports ?? [])[i].y) <= SAME_PLACE_MM);

/** The sheets of the set with room for the annotation of their drawings, and the sheets it does not fit on. */
export function sheetsWithAnnotationRoom(input: AnnotationLayoutInput): { sheets: ProjectSheet[]; tight: TightSheet[] } {
  const { document, extent } = input;
  const tight: TightSheet[] = [];
  const sheets = document.sheets.map((sheet) => {
    const members = membersOf(sheet, document.views);
    const vps = sheet.viewports ?? [];
    if (!members) return sheet;
    // The sheet as the layout places it, whether it stands there now or was moved from there by an earlier run.
    const places = placeViewports(members, members.map((v) => viewExtent(v, extent)), vps[0].scale, sheet, extent);
    const laid = { ...sheet, viewports: vps.map((vp, i) => ({ ...vp, x: places[i].x, y: places[i].y })) };
    if (!sheetIsAsLaid(laid, document.views, extent)) return sheet;
    if (!samePlaces(sheet, laid) && !samePlaces(sheet, spaced(laid, input, input.before).sheet)) return sheet;
    const next = spaced(laid, input, input.annotations.drafts);
    tight.push(...next.tight);
    return samePlaces(sheet, next.sheet) ? sheet : next.sheet;
  });
  return { sheets, tight };
}
