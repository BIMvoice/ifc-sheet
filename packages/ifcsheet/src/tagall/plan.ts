/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TAGALL's planner: the labels a plan still needs, from what the model says.
 * A door or window shows its mark (`elementMark`: its Tag, else the mark the
 * schedule gives its type), else a running number the tool gives it (and counts); a room shows its name and its area in the middle
 * of the room, the area read from the model's quantities, else from the
 * footprint. Labels are ordinary parametric labels (`labels/label-all.ts`), so
 * they keep following the model. Doors and windows are placed first, beside
 * their element and clear of everything (`labels/label-layout.ts`), then rooms
 * in the free middle of each footprint (`room-point.ts`). Pure given the
 * element reader; a second run adds only what is missing.
 */

import type { AnnotationType } from '../annotation-type.js';
import { pieceRects, symbolPieces } from '../dimall/avoid.js';
import { maskedOver } from '../dimall/over-lines.js';
import type { DraftReader, RectsOf } from '../dimall/measure.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { clipLoop } from '../clip-loop.js';
import { tableWidthEm } from '../text-advance.js';
import { textBoxOf } from '../text-leader.js';
import { wrapWidthEm } from '../text-wrap.js';
import { labelDraft, labelSize, type ElementReader, type LabelEnv, type LabelPlacement } from '../labels/label-draft.js';
import type { LabelExtras } from '../labels/label-extras.js';
import { convexHull, growRect, rectAround, rectHitsRing, rectsOverlap, ringBounds, type Rect } from '../labels/label-geometry.js';
import { DEFAULT_LEADER, DISPLACED_MM } from '../labels/label-leader.js';
import { labelSpacing, layoutElementOf, layoutLabels, solidHits, solidPieces, type LayoutElement, type SolidHits } from '../labels/label-layout.js';
import type { LabelTarget } from '../labels/label-place.js';
import { readFieldValue } from '../labels/label-resolve.js';
import { RectIndex } from '../labels/rect-index.js';
import { parseFieldRef } from '../labels/label-template.js';
import type { ViewElement } from '../labels/view-elements.js';

import { ringArea, type RoomOfPlan } from './footprint.js';
import { fitMarks, MARK_LEADER_MAX_MM, type FitMark, type FitTag } from './mark-fit.js';
import { fitRoomTags, ROOM_LEADER_MAX_MM, type PlacedRoomTag } from './room-fit.js';
import { roomLabelPoint } from './room-point.js';
import { narrowTagLeast, narrowTagPlace, tagForms, type FormPlace } from './room-narrow.js';
import { moveOffLines } from './room-off-lines.js';
import { crosses, roomLabelOutside } from './room-outside.js';
import { roomLabelSpill } from './room-spill.js';
import { windowSides } from './window-sides.js';
import { ALL_TAG_PARTS, AREA_FIELDS, MARK_TYPE_ID, ROOM_TYPE_ID, type TagAllSummary, type TagParts } from './types.js';

/** A moved room tag keeps at least half its text height clear of the text it avoids, so the two do not read as one block of text (the label clearance, 0.75 mm, is under a third of a 2.5 mm line). */
const SPILL_GAP = 0.5;

export interface TagAllDrafts {
  /** Every element the view draws, and the doors and windows among them. */
  elements: readonly ViewElement[];
  /**
   * What a section or an elevation cuts (the elements of the drawing that are `cut`): a room tag there keeps off it as on a plan,
   * where `elements` carries it. A section tags no doors or windows, so these are not `elements`.
   */
  cutElements?: readonly ViewElement[];
  targets: readonly LabelTarget[];
  /** The lines a section or an elevation shows: a door's or window's mark keeps off them where it can. */
  seenLines?: readonly { a: Pt; b: Pt }[];
  /** The lines that run across a plan's rooms: its dashed ones (`dashedLinesOf`) and its sections' cut lines (`sectionCutLines`). A room tag keeps off them where it can. */
  acrossLines?: readonly { a: Pt; b: Pt }[];
  /** The outlines of the doors and windows a section shows: a room tag there stands off them where it can, so their own marks have room. */
  openings?: readonly (readonly Pt[])[];
  /** Each room of the plan: its footprint and the GlobalId of its space. */
  rooms: readonly RoomOfPlan[];
  existing: readonly DraftEntity[];
  /**
   * The drafts of every view of the set, this one's among them or not. A section or an elevation reads the number a door
   * or window with no mark was given on another view from them (#1028), so the element reads the same on its plan and on
   * its elevation. Absent: the view's own (`existing`).
   */
  setDrafts?: readonly DraftEntity[];
  placement: LabelPlacement;
  types: { mark: AnnotationType; room: AnnotationType };
  /** How the labels read their elements, measure text, take their styles and ids (`labels/label-draft.ts`). */
  env: LabelEnv;
  /** Reads the drawn annotations (fonts, section links): the symbols a label keeps clear of. */
  reader: DraftReader;
  /** The boxes of the annotations already drawn. */
  rectsOf: RectsOf;
  /**
   * What the plan draws over its cut that a room's label keeps clear of: door leaves and swings, window frames, roof lines
   * and grid, as boxes (the source CEILTAG and the cross-reference marks use: `planSymbolObstacles`). The rooms' labels
   * keep off them as they keep off the marks placed before.
   */
  obstacles?: readonly Rect[];
  /** Which kinds to label (#497); absent: doors, windows and rooms. */
  parts?: TagParts;
  /** A detail's area, drawing metres: only what is seen in it is labelled, and every label stands inside it. */
  crop?: { min: Pt; max: Pt };
}

const MARK_REF = { kind: 'attribute', name: 'Mark' } as const;
const hasValue = (v: unknown): boolean => v !== undefined && v !== null && v !== '';
const within = (r: { min: Pt; max: Pt } | undefined, p: Pt) => !r || (p.x >= r.min.x && p.x <= r.max.x && p.y >= r.min.y && p.y <= r.max.y);
const isOpening = (className: string) => /^ifc(door|window)/i.test(className);
const labelledBy = (drafts: readonly DraftEntity[], typeId: string) => new Set(drafts.filter((d) => d.params.atype === typeId && typeof d.params.labelOf === 'string').map((d) => String(d.params.labelOf)));

/** The area the model states for a space, square metres; undefined when it states none. */
export function modelArea(read: ElementReader, guid: string): number | undefined {
  const el = read(guid);
  if (!el) return undefined;
  for (const path of AREA_FIELDS) {
    const ref = parseFieldRef(path);
    const v = ref ? readFieldValue(ref, el).value : undefined;
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    if (Number.isFinite(n) && n > 0) return n;
  }
  return undefined;
}

export function tagAllDrafts(input: TagAllDrafts): { drafts: DraftEntity[]; summary: TagAllSummary } {
  const { placement: at } = input;
  // On a section a tag stands close between walls and lines: its text is taken as wide as the PDF prints it where that is wider (`wrapWidthEm`).
  const printed: LabelEnv = { ...input.env, widthOf: (line, face) => Math.max((input.env.widthOf ?? tableWidthEm)(line, face), wrapWidthEm(line, face)) };
  const env = input.rooms.some((r) => r.floorArea !== undefined) ? printed : input.env;
  const read = env.read;
  const parts = input.parts ?? ALL_TAG_PARTS;
  // On a detail a room is labelled where it shows: inside the crop (its area stays the whole room's).
  const rooms = (parts.rooms ? input.rooms : []).flatMap((room) => {
    const shown = input.crop ? clipLoop(room.ring, input.crop) : room.ring;
    return shown.length >= 3 ? [{ room, shown }] : [];
  });
  const summary: TagAllSummary = { marks: 0, numbered: 0, rooms: 0, areaFromModel: 0, areaFromFootprint: 0, roomsTooSmall: 0, already: 0, noRooms: parts.rooms && rooms.length === 0, roomsOverLines: 0, roomsOutside: 0 };
  const drafts: DraftEntity[] = [];
  // The room tags keep their type's clear space from what they avoid (#842); absent, the standard one.
  const clear = labelSpacing(input.types.room.label?.gap).clear * at.paperUnit;

  // Doors and windows.
  const marked = labelledBy(input.existing, MARK_TYPE_ID);
  // A window's frame is cut in pieces: its mark stands beside the whole window, not beside its biggest jamb.
  const piecesOf = new Map(input.elements.flatMap((e) => (e.pieces ? [[e.renderId, e.pieces] as const] : [])));
  const whole = (t: LabelTarget): LabelTarget => { const pieces = /^ifcwindow/i.test(t.className) ? piecesOf.get(t.renderId) : undefined; return pieces ? { ...t, ring: convexHull(pieces.flat()) } : t; };
  const openings = input.targets.filter((t) => isOpening(t.className) && (/^ifcdoor/i.test(t.className) ? parts.doors : parts.windows));
  const firstSeen = new Set<string>();
  const todo = openings.filter((t) => !marked.has(t.guid) && !firstSeen.has(t.guid) && !!firstSeen.add(t.guid)).map(whole);
  summary.already += openings.length - todo.length;
  let counter = Math.max(0, ...input.existing.map((d) => (typeof d.params.numbered === 'number' ? d.params.numbered : 0)));
  const extrasOf = new Map<string, LabelExtras>();
  for (const t of todo) {
    const el = read(t.guid);
    if (!el) continue;
    // Numbered only when the mark reads nothing (the office's sources for it included): never the Name, never a class word.
    if (!hasValue(readFieldValue(MARK_REF, el).value)) extrasOf.set(t.guid, { numbered: ++counter });
  }
  // The marks stand their type's gap from their door or window (#842), and keep it from each other and what they avoid.
  const markGap = input.types.mark.label?.gap;
  const gap = labelSpacing(markGap).gap * at.paperUnit;
  // On a detail a mark is drawn where its middle is inside the crop: no mark stands there with the crop's edge through it, where it can.
  const { crop } = input;
  const cutByCrop = (c: Pt, w: number, h: number): boolean => { const r = rectAround(c, w, h); return !!crop && within(crop, c) && (r.x0 < crop.min.x || r.x1 > crop.max.x || r.y0 < crop.min.y || r.y1 > crop.max.y); };
  const items = todo.flatMap((t) => {
    const size = labelSize(env, input.types.mark, t.guid, at.textHeight, at.locale, extrasOf.get(t.guid));
    return size ? [{ id: String(t.renderId), ring: t.ring, ...size, ...(crop ? { cost: (c: Pt) => (cutByCrop(c, size.w, size.h) ? 2e6 : 0) } : {}), ...(/^ifcdoor/i.test(t.className) ? { preferred: beyondSwing(t.ring, size.w, size.h, gap) } : { fallback: beyondSwing(t.ring, size.w, size.h, gap).slice(2) }) }] : [];
  });
  // What a label keeps clear of besides the elements' outlines: the room a door swings through, and the section symbols on the plan.
  const swings = input.targets.filter((t) => /^ifcdoor/i.test(t.className)).map((t): LayoutElement => ({ id: String(t.renderId), ring: swingOf(t.ring) }));
  const sections = pieceRects(symbolPieces(input.existing, input.reader), 0.2 * at.textHeight);
  // Everything a label keeps clear of sits on a grid (`labels/rect-index.ts`): a place is tested against the boxes near it, not against every box of the plan.
  const placed = input.rectsOf(input.existing);
  const base = [...placed, ...sections];
  const index = new RectIndex(4 * at.textHeight);
  for (const r of base) index.add(r);
  const outlines = input.elements.map(layoutElementOf);
  const elements = [...outlines, ...swings];
  const markClear = labelSpacing(markGap).clear * at.paperUnit;
  const scene = { elements, annotations: index, paperUnit: at.paperUnit, ...(markGap === undefined ? {} : { gapMm: markGap }) };
  // The window marks along one side of the building on one side of their wall: placed once to see where they go, then again (`window-sides.ts`).
  const trial = new RectIndex(4 * at.textHeight);
  for (const r of base) trial.add(r);
  const windowIds = new Set(todo.filter((t) => /^ifcwindow/i.test(t.className)).map((t) => String(t.renderId)));
  const sides = windowSides(items, (id) => windowIds.has(id), input.elements.filter((e) => e.cut).map(layoutElementOf), at.paperUnit);
  const spots = layoutLabels(sides.settled(layoutLabels(sides.outside, { ...scene, annotations: trial })), scene);
  // What the rooms keep clear of: the same boxes and the marks drawn (a mark that was placed but not drawn, outside a detail's crop, is not one).
  const roomIndex = new RectIndex(4 * at.textHeight);
  // A room tag keeps half its text height clear of what is already on the view, wherever it goes, as one that does not fit does
  // (`SPILL_GAP`, #796); the label clearance alone let FZK's Galerie tag sit 1.1 mm beside a note put where it goes.
  // The same boxes as a list, the room tags' own left out: what a tag made to fit keeps clear of (`room-fit.ts`).
  const roomObstacles: Rect[] = [...placed.map((r) => growRect(r, Math.max(0, SPILL_GAP * at.textHeight - clear))), ...sections, ...(input.obstacles ?? [])];
  for (const r of roomObstacles) roomIndex.add(r);
  // What a room tag that does not fit moves clear of: real texts only (the notes, tags and labels drawn, never a door swing or a frame), and not over a cut wall.
  const textIndex = new RectIndex(4 * at.textHeight);
  for (const r of base) textIndex.add(r);
  // The same texts without the marks: what a mark moved keeps clear of (`mark-fit.ts`).
  const noteIndex = new RectIndex(4 * at.textHeight);
  for (const r of base) noteIndex.add(r);
  // The door leaves, swings and window frames of the plan (not the dashed grid and roof lines, which a tag may lie over): a tag that spills keeps off them when it can.
  const symbolIndex = new RectIndex(4 * at.textHeight);
  for (const r of input.obstacles ?? []) if (!(r as { dashed?: boolean }).dashed) symbolIndex.add(r);
  const walls = new RectIndex<readonly Pt[]>(4 * at.textHeight);
  for (const t of input.targets) if (/^ifc(wall|curtainwall|column)/i.test(t.className)) walls.add(ringBounds(t.ring), t.ring);
  const markTags: (FitMark & { target: LabelTarget; draftAt: number })[] = [];
  for (const t of todo) {
    const spot = spots.get(String(t.renderId));
    const extras = extrasOf.get(t.guid) ?? {};
    const draft = spot ? labelDraft(env, input.types.mark, t.guid, spot.centre, at, t.ring, extras) : null;
    if (!draft || !spot || !within(input.crop, spot.centre)) continue;
    markTags.push({ id: String(t.renderId), ring: t.ring, box: rectAround(spot.centre, ...sizeOf(items, t)), ...leaderTipOf(draft), target: t, draftAt: drafts.length });
    drafts.push(draft);
    roomIndex.add(rectAround(spot.centre, ...sizeOf(items, t)));
    textIndex.add(rectAround(spot.centre, ...sizeOf(items, t)));
    summary.marks++;
    if (extras.numbered !== undefined) summary.numbered++;
  }

  // Rooms.
  const roomed = labelledBy(input.existing, ROOM_TYPE_ID);
  const rings = [...input.elements.map((e) => e.ring), ...swings.map((s) => s.ring)];
  const ringIndex = new RectIndex<readonly Pt[]>(4 * at.textHeight);
  for (const ring of rings) ringIndex.add(ringBounds(ring), ring);
  // What a room tag keeps its text off (#897's rule for the marks): every piece the plan cuts, not only each element's biggest
  // (`solidPieces`); the door swings and what is seen beyond the cut too when it looks for a place.
  const roomElements = [...input.elements, ...(input.cutElements ?? [])];
  const pieces = solidPieces(roomElements.filter((e) => e.cut).map(layoutElementOf));
  const ringsOn = (list: readonly { b: Rect; ring: readonly Pt[] }[]) => {
    const index = new RectIndex<readonly Pt[]>(4 * at.textHeight);
    for (const r of list) index.add(r.b, r.ring);
    return index;
  };
  const swingRings = swings.map((s) => ({ b: ringBounds(s.ring), ring: s.ring }));
  // Whether a tag lies over the cut is read from the cut as drawn (`cutOutlines`), not from the hulls the search keeps clear of.
  const cut = ringsOn(roomElements.flatMap((e) => (e.cut ? (e.cutOutlines ?? e.pieces ?? [e.ring]) : [])).map((ring) => ({ b: ringBounds(ring), ring })));
  // Where an off-the-cut tag may go: clear of everything drawn, else clear of the cut and the swings only.
  const drawn = solidPieces(roomElements.map(layoutElementOf));
  const offCut = [ringsOn([...drawn, ...swingRings]), ringsOn([...pieces, ...swingRings])];
  // Clear of everything drawn, the door swings as the plan draws them (`obstacles`), not the squares their doors may sweep: in a
  // WC those squares leave no place at all. The squares only when the caller gives no drawn ones.
  const cutIds = new Set(roomElements.flatMap((e) => (e.cut ? [String(e.renderId)] : [])));
  const fixtures = new Set(drawn.flatMap((o) => (cutIds.has(o.id) ? [] : [o.ring])));
  const offDrawn = input.obstacles?.length ? ringsOn(drawn) : offCut[0]!;
  const overCut = (c: Pt, w: number, h: number): boolean => boxOverCut(rectAround(c, w, h));
  const boxOverCut = (tag: Rect): boolean => {
    let over = false;
    cut.query(tag, (_, ring) => (over = rectHitsRing(tag, ring)));
    return over;
  };
  // The box the tag's text is drawn in, which is what lies over the cut or not.
  const textRectOf = (d: DraftEntity, as = env): Rect => {
    const pts = d.shape.type === 'text' ? textBoxOf(d.shape.p, d.shape.text, d.shape.height, d.shape.rotation, d.shape.frame, env.up, as.widthOf, d.shape.align, undefined, env.right) : [];
    return { x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) };
  };
  const drawnOverCut = (d: DraftEntity): boolean => d.shape.type === 'text' && boxOverCut(textRectOf(d));
  const roomTags: PlacedRoomTag[] = [];
  const seen = new Set<string>();
  for (const { room, shown } of rooms) {
    if (seen.has(room.guid)) continue;
    seen.add(room.guid);
    if (roomed.has(room.guid)) { summary.already++; continue; }
    const fromModel = modelArea(read, room.guid) !== undefined;
    // A plan's footprint is the floor; a section's outline (`floorArea` present) is a slice, so its area is the space's own floor area or none.
    const computed = room.floorArea === undefined ? ringArea(room.ring) : room.floorArea;
    let extras: LabelExtras = fromModel || computed === null ? {} : { computedArea: computed };
    let size = labelSize(env, input.types.room, room.guid, at.textHeight, at.locale, extras);
    if (!size) continue;
    let turned = false;
    // On a section the lines the drawing shows in the room are kept clear of when there is room to; when there is not, the label goes over the fewest of them (`room-point-least.ts`) and the run says so.
    const hard = { rects: [], rings: [], rectIndex: roomIndex, ringIndex };
    const offLines = { ...hard, rects: room.preferClear ?? [] }, openings = input.openings ?? [];
    const offOpenings = room.preferClear?.length && openings.length ? roomLabelPoint(shown, size.w, size.h, { ...offLines, rings: openings }, clear) : null;
    const wanted = offOpenings?.fits ? offOpenings : room.preferClear?.length ? roomLabelPoint(shown, size.w, size.h, offLines, clear) : null;
    let spot = wanted?.fits ? wanted : roomLabelPoint(shown, size.w, size.h, hard, clear);
    let tip: Pt | undefined;
    if (wanted && (!wanted.fits || overCut(wanted.centre, size.w, size.h))) {
      // No place inside the room clear of the lines and the cut as it is: on more lines or upright (`room-narrow.ts`); else outside it and every
      // other room, with a short leader into the room; failing that, over the fewest lines, and the run says so.
      const plain = extras;
      const forms = tagForms((reflow) => labelSize(env, input.types.room, room.guid, at.textHeight, at.locale, reflow ? { ...plain, reflow } : plain));
      const take = (p: FormPlace): void => {
        const { reflow, w, h } = p.form;
        [extras, size, turned, spot] = [reflow ? { ...plain, reflow } : plain, { w, h }, p.form.turned === true, { centre: p.centre, fits: true }];
      };
      const own = narrowTagPlace(shown, forms, { ...offLines, ringIndex: cut }, openings, clear);
      const outside = !own && room.outside ? roomLabelOutside(shown, size.w, size.h, room.outside, roomIndex, clear) : null;
      if (own) take(own);
      else if (outside) {
        spot = { centre: outside.centre, fits: true };
        tip = outside.tip;
        summary.roomsOutside++;
      } else {
        const least = narrowTagLeast(shown, forms, room.preferClear ?? [], roomIndex);
        if (least) take(least);
        summary.roomsOverLines++;
      }
    }
    // Too big for its room, with no place inside: it still keeps off the texts already drawn, beside its deepest point with a leader to it; none free keeps the deepest point.
    if (!spot.fits && !tip) {
      const spill = roomLabelSpill(shown, size.w, size.h, spot.centre, textIndex, Math.max(clear, SPILL_GAP * at.textHeight), { crop: input.crop, walls, symbols: symbolIndex });
      if (spill) { spot = { centre: spill.centre, fits: false }; tip = spill.tip; }
    }
    // Over a cut piece (measured on FZK's ground floor: the living room's tag on a flight of the stair, the floor slab below
    // having left it no place "clear" in the room): the deepest place inside the room off every piece and clear of the rest,
    // with no leader. With none, it keeps its place. A tag off the cut is never moved.
    if (overCut(spot.centre, size.w, size.h)) {
      for (const ringIndex of offCut) {
        const off = roomLabelPoint(shown, size.w, size.h, { rects: [], rings: [], rectIndex: roomIndex, ringIndex }, clear);
        if (off.fits) { spot = off; tip = undefined; break; }
      }
    }
    const placed = labelDraft(env, input.types.room, room.guid, spot.centre, turned ? { ...at, turned: true } : at, undefined, extras);
    // The leader stays as it is drawn: the tag is not on the room, so `settleLeader` must not take it for a label with none (`leaderFixed`).
    const draft = placed && tip && placed.shape.type === 'text' ? { ...placed, shape: { ...placed.shape, leader: tip }, params: { ...placed.params, leaderFixed: true } } : placed;
    if (!draft) continue;
    roomTags.push({ guid: room.guid, shown, extras, centre: spot.centre, ...size, draft, over: drawnOverCut(draft), fits: spot.fits, ...(tip ? { tip } : {}), ...(room.preferClear?.length ? { lines: room.preferClear } : {}), ...(room.outside ? { outside: room.outside } : {}) });
    roomIndex.add(growRect(rectAround(spot.centre, size.w, size.h), 0));
    textIndex.add(rectAround(spot.centre, size.w, size.h));
    summary.rooms++;
    if (fromModel) summary.areaFromModel++; else summary.areaFromFootprint++;
  }
  // A tag still over the cut or over another text, or with a long or crossing leader: inside whole or compact, else beside the room
  // with a short leader, else its number alone, else as it is (`room-fit.ts`).
  const moved = new Set<number>(), roomSolid = [...offCut, ringsOn(pieces)];
  const fitRooms = (marks: readonly Rect[]) => fitRoomTags(roomTags, {
    env, type: input.types.room, at, clear, obstacles: [...roomObstacles, ...marks], texts: [...base, ...marks], solid: roomSolid, offDrawn, fixtures, cut, overCut: drawnOverCut,
    leaderMax: ROOM_LEADER_MAX_MM * at.paperUnit, crop: input.crop, wholeFirst: input.cutElements !== undefined,
  }, moved);
  let fitted = fitRooms(markTags.map((m) => m.box));
  // A mark a room tag was put over, or whose leader runs over a tag, goes where it is clear (`mark-fit.ts`); a room tag still over one looks again at the place the marks left.
  // The door leaves and swings as the plan draws them (the grounds its doors may sweep, when the caller gives no drawn ones).
  let solid: SolidHits | undefined;
  const solidHere = (): SolidHits => (solid ??= solidHits(input.obstacles?.length ? outlines : elements, markClear, Math.max(1e-6, ...items.map((i) => Math.max(i.w, i.h)))));
  const marksMoved = fitMarks(markTags, roomTags.map(fitTagOf), {
    clearOfDrawing: (id, c, w, h) => {
      const box = rectAround(c, w, h);
      return !noteIndex.any(growRect(box, markClear)) && !symbolIndex.any(box) && solidHere()(id, c, w, h, true).n === 0;
    },
    gap, clear: markClear, leader: input.types.mark.label?.leader ?? DEFAULT_LEADER, displaced: DISPLACED_MM * at.paperUnit, leaderMax: MARK_LEADER_MAX_MM * at.paperUnit, crop: input.crop, lines: input.acrossLines,
  });
  for (const [i, centre] of marksMoved) {
    const m = markTags[i];
    const draft = labelDraft(env, input.types.mark, m.target.guid, centre, at, m.ring, extrasOf.get(m.target.guid) ?? {});
    if (!draft) continue;
    drafts[m.draftAt] = { ...draft, id: drafts[m.draftAt].id };
    m.box = rectAround(centre, m.box.x1 - m.box.x0, m.box.y1 - m.box.y0);
  }
  if (marksMoved.size && roomTags.some((t) => markTags.some((m) => rectsOverlap(fitTagOf(t).box, m.box)))) fitted = fitRooms(markTags.map((m) => m.box));
  // The names off the lines that run across the rooms, as wide as the PDF prints them.
  if (input.acrossLines?.length) {
    const formOf = (t: PlacedRoomTag) => tagForms((reflow) => labelSize(printed, input.types.room, t.guid, at.textHeight, at.locale, reflow ? { ...t.extras, reflow } : t.extras));
    moveOffLines(roomTags, {
      lines: input.acrossLines, clear, obstacles: [...roomObstacles, ...markTags.map((m) => m.box)], drawn: offDrawn, textRect: (d) => textRectOf(d, printed), overCut: drawnOverCut, forms: formOf,
      draft: (t, extras, centre) => labelDraft(printed, input.types.room, t.guid, centre, at, undefined, extras),
    });
  }
  if (fitted.compact) summary.roomsCompact = fitted.compact;
  if (fitted.leader) summary.roomsLeader = fitted.leader;
  // On a section the tags the fit left over a line are told as the first pass tells its own.
  if (roomTags.some((t) => t.outside)) summary.roomsOverLines = roomTags.filter((t) => t.outside && t.draft.shape.type === 'text' && crosses(textRectOf(t.draft), t.outside.lines)).length;
  for (const t of roomTags) {
    // A name no place is clear for breaks the line it stands on.
    drafts.push({ ...t.draft, shape: maskedOver(t.draft.shape, input.acrossLines ?? [], input.reader.measure) });
    if (!t.fits) summary.roomsTooSmall++;
  }
  return { drafts, summary };
}

/**
 * Where a door's tag goes, in order: on the door's axis beyond the leaf's reach, on either side; then at growing
 * distances all round it. The first free one is taken; the tag then carries a leader to the door.
 */
function beyondSwing(ring: readonly Pt[], w: number, h: number, gap: number): Pt[] {
  const b = ringBounds(ring);
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0, c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  const along = bw >= bh;
  const reach = Math.max(bw, bh) + Math.min(bw, bh) / 2 + gap + (along ? h : w) / 2;
  const axis = [1, -1].map((s) => (along ? { x: c.x, y: c.y + s * reach } : { x: c.x + s * reach, y: c.y }));
  const round = [1, 1.5, 2, 2.5].flatMap((k) => Array.from({ length: 8 }, (_, i): Pt => {
    const a = (i * Math.PI) / 4;
    return { x: c.x + Math.cos(a) * k * (reach + w / 2), y: c.y + Math.sin(a) * k * (reach + h / 2) };
  }));
  return [...axis, ...round];
}

/** The ground a door leaf may sweep: its outline grown by its own length, to both sides of it. */
function swingOf(ring: readonly Pt[]): Pt[] {
  const b = ringBounds(ring);
  const w = b.x1 - b.x0, h = b.y1 - b.y0, reach = Math.max(w, h);
  const [gx, gy] = w >= h ? [0, reach] : [reach, 0];
  return [{ x: b.x0 - gx, y: b.y0 - gy }, { x: b.x1 + gx, y: b.y0 - gy }, { x: b.x1 + gx, y: b.y1 + gy }, { x: b.x0 - gx, y: b.y1 + gy }];
}

const fitTagOf = (t: PlacedRoomTag): FitTag => ({ box: rectAround(t.centre, t.w, t.h), ...(t.tip ? { tip: t.tip } : {}) });

const leaderTipOf = (d: DraftEntity): { tip?: Pt } => (d.shape.type === 'text' && d.shape.leader ? { tip: d.shape.leader } : {});

const sizeOf = (items: readonly { id: string; w: number; h: number }[], t: LabelTarget): [number, number] => {
  const i = items.find((x) => x.id === String(t.renderId));
  return [i?.w ?? 0, i?.h ?? 0];
};

