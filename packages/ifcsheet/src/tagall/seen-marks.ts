/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TAGALL's door and window marks on a section or an elevation (#1028): one mark for each door and window the view shows,
 * beside it, as a plan has them. The view shows one when it cuts it, or sees its face: an element only its hidden lines
 * reach (one on the far facade, one behind a wall) is not in the view's elements at all (`labels/view-elements.ts`), and
 * one seen edge-on (a window in a wall the view looks along) is a sliver, not a face. The marks are the plan's own label
 * (`types.mark`), placed by the same layout (`labels/label-layout.ts`): each takes the first place beside its element clear
 * of the other doors and windows, of what the view cuts, of the annotations already there and of the marks placed before
 * it. They go after the room tags of the same run and keep off them and their leaders, so the rooms of a section stand
 * where they stood. A door or window seen in a room the view cuts has its mark in that room, beside it or inside its own
 * outline, before any place in another room, where it would read as that room's (the demo's lift doors were tagged one floor
 * down). It keeps off the lines the view draws where it can (a facade's storey and corner lines ran through the demo's tags).
 * A tag with no place clear of the lines stands close to its window all the same and hides the line behind it (`mask`), rather than far
 * off on a leader. A leader keeps off the names of the rooms; a door or window seen beyond the cut whose tag could reach it only across
 * one (a sliver of a window behind a shaft its name fills) gets none on this view: the plan and the elevation have it.
 * A door on a plan keeps its mark off its swing; seen from the side it has none to keep off.
 */

import { pieceRects, symbolPieces } from '../dimall/avoid.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { textRectOf } from '../labels/label-attach.js';
import { labelDraft, labelSize } from '../labels/label-draft.js';
import type { LabelExtras } from '../labels/label-extras.js';
import { pointInRing, rectAround, rectInsideRing, ringBounds, type Rect } from '../labels/label-geometry.js';
import { DEFAULT_LEADER, DISPLACED_MM, leaderTip } from '../labels/label-leader.js';
import { candidateCentres, orientedBox } from '../labels/label-candidates.js';
import { labelSpacing, layoutElementOf, layoutLabels, type LayoutElement, type LayoutItem } from '../labels/label-layout.js';
import type { LabelTarget } from '../labels/label-place.js';
import { readFieldValue } from '../labels/label-resolve.js';
import { RectIndex } from '../labels/rect-index.js';
import type { ViewElement } from '../labels/view-elements.js';
import type { TagAllDrafts } from './plan.js';
import { linesThrough, segmentHitsRect } from './room-outside.js';
import { ALL_TAG_PARTS, MARK_TYPE_ID, ROOM_TYPE_ID } from './types.js';

/**
 * A door or window seen beyond the cut shows its face when what is seen of it is at least this wide and this high, metres;
 * narrower, it is seen edge-on. Known limit: a real opening narrower than this seen face-on (a 0.15 m slit window) is
 * taken for one seen edge-on and gets no mark; the Tag tool places it by hand.
 */
export const SEEN_FACE_MIN = 0.2;

/** What a leader costs a mark's place, in lines through the mark: close by over a line or two, hidden behind it, before clear of them on a leader. */
const LEADER_COST = 4.5;
/** ... and a leader over a room's name: any other place in the room first. */
const NAME_COST = 1000;

const MARK_REF = { kind: 'attribute', name: 'Mark' } as const;
const isDoor = (className: string) => /^ifcdoor/i.test(className);
const isOpening = (className: string) => /^ifc(door|window)/i.test(className);
const hasValue = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

/**
 * The doors and windows among `targets` (the elements of a section's or an elevation's drawing) that the view shows:
 * the ones it cuts (`cutElements`) and the ones whose face it sees. One per element, in the order given.
 */
export function seenOpenings(targets: readonly LabelTarget[], cutElements: readonly ViewElement[] = []): LabelTarget[] {
  const cut = new Set(cutElements.map((e) => e.renderId));
  const taken = new Set<string>();
  return targets.filter((t) => {
    if (!isOpening(t.className) || taken.has(t.guid)) return false;
    const b = ringBounds(t.ring);
    if (!cut.has(t.renderId) && Math.min(b.x1 - b.x0, b.y1 - b.y0) < SEEN_FACE_MIN) return false;
    taken.add(t.guid);
    return true;
  });
}

/** Places inside an opening's outline for its mark (`w` by `h`): its middle, nearer the top and the foot, then the middle of each pane of a two-pane window; none when it is too big. */
function insideOf(ring: readonly Pt[], w: number, h: number): Pt[] {
  const b = ringBounds(ring), reach = (b.y1 - b.y0 - h) / 2;
  if (w > b.x1 - b.x0 || reach < 0) return [];
  const at = (side: number, k: number): Pt => ({ x: (b.x0 + b.x1) / 2 + (side * (b.x1 - b.x0)) / 4, y: (b.y0 + b.y1) / 2 + k * reach });
  return [at(0, 0), at(0, 0.75), at(0, -0.75), at(-1, 0), at(1, 0)];
}

/** Where the mark of an opening seen in one of `rooms` belongs: in that room. */
function homeOf(ring: readonly Pt[], w: number, h: number, rooms: TagAllDrafts['rooms']): Pick<LayoutItem, 'home'> {
  const b = ringBounds(ring), c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  const room = rooms.find((r) => pointInRing(r.ring, c));
  return !room ? {} : { home: (p) => rectInsideRing(rectAround(p, w, h), room.ring) };
}

/** A leader as boxes along it: a slanted one's own box would keep the marks out of half a room. */
function leaderBoxes(a: Pt, b: Pt, step: number): Rect[] {
  const n = Math.min(200, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(step, 1e-6))));
  return Array.from({ length: n }, (_, i) => {
    const p = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }, q = { x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n };
    return { x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y) };
  });
}

export interface SeenMarks {
  drafts: DraftEntity[];
  /** Marks added, and how many of those the tool numbered because the model gives the element no mark. */
  marks: number;
  numbered: number;
  /** Doors and windows the view shows that already had theirs. */
  already: number;
}

/**
 * The marks a section or an elevation still needs. `input.targets` are the elements of its drawing, `input.cutElements`
 * what it cuts, `placedNow` the tags this run has just placed on it (its room tags), which the marks keep off.
 */
export function seenMarkDrafts(input: TagAllDrafts, placedNow: readonly DraftEntity[] = []): SeenMarks {
  const { placement: at, env } = input;
  const parts = input.parts ?? ALL_TAG_PARTS;
  const cutElements = input.cutElements ?? [];
  const seen = seenOpenings(input.targets, cutElements);
  const wanted = seen.filter((t) => (isDoor(t.className) ? parts.doors : parts.windows));
  const marked = new Set(input.existing.filter((d) => d.params.atype === MARK_TYPE_ID && typeof d.params.labelOf === 'string').map((d) => String(d.params.labelOf)));
  const todo = wanted.filter((t) => !marked.has(t.guid));
  const out: SeenMarks = { drafts: [], marks: 0, numbered: 0, already: wanted.length - todo.length };
  if (todo.length === 0) return out;

  // Numbered only when the mark reads nothing, as on a plan: never the Name, never a class word. An element a view of the
  // set has numbered already (its plan) keeps that number here, so it reads the same on both; one no view has numbered
  // takes the next number past the highest in the set, so it never shares one with another element.
  const numberOf = new Map<string, number>();
  let counter = 0;
  for (const d of [...(input.setDrafts ?? []), ...input.existing]) {
    if (typeof d.params.numbered !== 'number') continue;
    counter = Math.max(counter, d.params.numbered);
    if (d.params.atype === MARK_TYPE_ID && typeof d.params.labelOf === 'string' && !numberOf.has(d.params.labelOf)) numberOf.set(d.params.labelOf, d.params.numbered);
  }
  const extrasOf = new Map<string, LabelExtras>();
  for (const t of todo) {
    const el = env.read(t.guid);
    if (el && !hasValue(readFieldValue(MARK_REF, el).value)) extrasOf.set(t.guid, { numbered: numberOf.get(t.guid) ?? ++counter });
  }
  const gapMm = input.types.mark.label?.gap, gap = labelSpacing(gapMm).gap * at.paperUnit;
  // Close beside it on any side, the sides in one order for all (the windows of a column alike, on every floor), then inside it, then farther off.
  const placesOf = (ring: readonly Pt[], w: number, h: number): Pt[] => [...candidateCentres({ box: orientedBox(ring), w, h, gap, away: { x: 0, y: 0 } }).slice(0, 8), ...insideOf(ring, w, h)];
  // The names of the rooms: those of this run and those an earlier one left, so a second run decides as the first did.
  const names = [...input.existing.filter((d) => d.params.atype === ROOM_TYPE_ID), ...placedNow].flatMap((d) => (d.shape.type === 'text' ? [textRectOf(d.shape, env.up, env.widthOf, env.right)] : []));
  const mode = input.types.mark.label?.leader ?? DEFAULT_LEADER;
  /** What the leader of a mark at `c` costs: nothing for none. */
  const leaderCost = (ring: readonly Pt[], c: Pt, w: number, h: number): number => {
    const tip = leaderTip(mode, rectAround(c, w, h), ring, DISPLACED_MM * at.paperUnit);
    return !tip ? 0 : names.some((n) => segmentHitsRect(n, c, tip)) ? NAME_COST : LEADER_COST;
  };
  const items = todo.flatMap((t) => {
    const size = labelSize(env, input.types.mark, t.guid, at.textHeight, at.locale, extrasOf.get(t.guid));
    return size ? [{ id: String(t.renderId), ring: t.ring, ...size, preferred: placesOf(t.ring, size.w, size.h), ...homeOf(t.ring, size.w, size.h, input.rooms), cost: (c: Pt) => leaderCost(t.ring, c, size.w, size.h) }] : [];
  });

  // What a mark keeps clear of: the annotations on the view, the section symbols, and the tags of this run with their leaders.
  const taken = new RectIndex(4 * at.textHeight);
  for (const r of input.rectsOf(input.existing)) taken.add(r);
  for (const r of pieceRects(symbolPieces(input.existing, input.reader), 0.2 * at.textHeight)) taken.add(r);
  for (const d of placedNow) {
    if (d.shape.type !== 'text') continue;
    const box = textRectOf(d.shape, env.up, env.widthOf, env.right);
    taken.add(box);
    if (d.shape.leader) for (const r of leaderBoxes({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 }, d.shape.leader, at.textHeight)) taken.add(r);
  }
  // ... and among the view's elements: every door and window it draws (one seen edge-on too), and what it cuts. The wall a
  // window stands in is not one: seen from the side its outline is the whole facade, and a mark beside its window lies over it.
  const cutIds = new Set(cutElements.map((e) => e.renderId));
  const elements: LayoutElement[] = [
    ...cutElements.map(layoutElementOf),
    ...input.targets.filter((t) => isOpening(t.className) && !cutIds.has(t.renderId)).map((t): LayoutElement => ({ id: String(t.renderId), ring: t.ring })),
  ];
  const { seenLines } = input;
  const spots = layoutLabels(items, { elements, annotations: taken, names, paperUnit: at.paperUnit, ...(gapMm === undefined ? {} : { gapMm }), ...(seenLines ? { linesIn: (box) => linesThrough(box, seenLines) } : {}) });

  const sizeOf = new Map(items.map((i) => [i.id, i]));
  const inCrop = (p: Pt) => !input.crop || (p.x >= input.crop.min.x && p.x <= input.crop.max.x && p.y >= input.crop.min.y && p.y <= input.crop.max.y);
  for (const t of todo) {
    const spot = spots.get(String(t.renderId));
    if (!spot || !inCrop(spot.centre)) continue;
    const size = sizeOf.get(String(t.renderId))!;
    if (!cutIds.has(t.renderId) && leaderCost(t.ring, spot.centre, size.w, size.h) >= NAME_COST) continue;
    const extras = extrasOf.get(t.guid) ?? {};
    const draft = labelDraft(env, input.types.mark, t.guid, spot.centre, at, t.ring, extras);
    if (!draft) continue;
    const struck = seenLines !== undefined && draft.shape.type === 'text' && draft.shape.frame !== undefined && linesThrough(rectAround(spot.centre, size.w, size.h), seenLines) > 0;
    out.drafts.push(struck && draft.shape.type === 'text' ? { ...draft, shape: { ...draft.shape, mask: true } } : draft);
    out.marks++;
    if (extras.numbered !== undefined) out.numbered++;
  }
  return out;
}
