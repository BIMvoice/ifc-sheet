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
 * where they stood. A door on a plan keeps its mark off its swing; seen from the side it has none to keep off.
 */

import { pieceRects, symbolPieces } from '../dimall/avoid.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { textRectOf } from '../labels/label-attach.js';
import { labelDraft, labelSize } from '../labels/label-draft.js';
import type { LabelExtras } from '../labels/label-extras.js';
import { ringBounds, type Rect } from '../labels/label-geometry.js';
import { layoutElementOf, layoutLabels, type LayoutElement } from '../labels/label-layout.js';
import type { LabelTarget } from '../labels/label-place.js';
import { readFieldValue } from '../labels/label-resolve.js';
import { RectIndex } from '../labels/rect-index.js';
import type { ViewElement } from '../labels/view-elements.js';
import type { TagAllDrafts } from './plan.js';
import { ALL_TAG_PARTS, MARK_TYPE_ID } from './types.js';

/**
 * A door or window seen beyond the cut shows its face when what is seen of it is at least this wide and this high, metres;
 * narrower, it is seen edge-on. Known limit: a real opening narrower than this seen face-on (a 0.15 m slit window) is
 * taken for one seen edge-on and gets no mark; the Tag tool places it by hand.
 */
export const SEEN_FACE_MIN = 0.2;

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
  const items = todo.flatMap((t) => {
    const size = labelSize(env, input.types.mark, t.guid, at.textHeight, at.locale, extrasOf.get(t.guid));
    return size ? [{ id: String(t.renderId), ring: t.ring, ...size }] : [];
  });

  // What a mark keeps clear of: the annotations on the view, the section symbols, and the tags of this run with their leaders.
  const taken = new RectIndex(4 * at.textHeight);
  for (const r of input.rectsOf(input.existing)) taken.add(r);
  for (const r of pieceRects(symbolPieces(input.existing, input.reader), 0.2 * at.textHeight)) taken.add(r);
  for (const d of placedNow) {
    if (d.shape.type !== 'text') continue;
    const box = textRectOf(d.shape, env.up, env.widthOf);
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
  const gapMm = input.types.mark.label?.gap;
  const spots = layoutLabels(items, { elements, annotations: taken, paperUnit: at.paperUnit, ...(gapMm === undefined ? {} : { gapMm }) });

  const inCrop = (p: Pt) => !input.crop || (p.x >= input.crop.min.x && p.x <= input.crop.max.x && p.y >= input.crop.min.y && p.y <= input.crop.max.y);
  for (const t of todo) {
    const spot = spots.get(String(t.renderId));
    if (!spot || !inCrop(spot.centre)) continue;
    const extras = extrasOf.get(t.guid) ?? {};
    const draft = labelDraft(env, input.types.mark, t.guid, spot.centre, at, t.ring, extras);
    if (!draft) continue;
    out.drafts.push(draft);
    out.marks++;
    if (extras.numbered !== undefined) out.numbered++;
  }
  return out;
}
