/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What TAGALL does with a door or window mark left in trouble once every mark and room tag of the plan has its place: over
 * another tag (the marks go first, so a room tag with no room left was put over one), or with a leader running over one (the
 * marks' own places do not look at leaders). The mark goes to the nearest place to its door or window, on a grid round it,
 * that is clear of every tag, note, cut piece and door swing, whose leader runs over no tag, and that is on no other
 * tag's leader. A mark a line across the plan runs through (a section's cut line, a dashed one) goes to the nearest such place
 * clear of those lines too. A mark in trouble for its leader only moves where its leader gets no longer; one over a tag may have a
 * leader up to `MARK_LEADER_MAX_MM`. With no such place it stays where it is. A mark in no trouble is never moved. Pure
 * and deterministic.
 */

import type { Pt } from '../draft-types.js';
import { leaderTip, type LeaderMode } from '../labels/label-leader.js';
import { growRect, rectAround, ringBounds, type Rect } from '../labels/label-geometry.js';
import { RectIndex } from '../labels/rect-index.js';
import { leaderStart } from '../text-leader.js';
import { linesThrough, segmentHitsRect } from './room-outside.js';

/** The longest leader of a mark moved off another tag, paper millimetres. */
export const MARK_LEADER_MAX_MM = 12;

/** How much of a tag's height at its edge a line may run in without striking it. */
const EDGE = 0.2;

/** A tag on the plan: its box, and where its leader ends when it has one. */
export interface FitTag {
  box: Rect;
  tip?: Pt;
}

export interface FitMark extends FitTag {
  id: string;
  /** Its door's or window's outline. */
  ring: readonly Pt[];
}

export interface MarkFitScene {
  /** Whether a mark of `w` by `h` at `c` is clear of the drawing: its elements, door swings, notes and symbols. */
  clearOfDrawing: (id: string, c: Pt, w: number, h: number) => boolean;
  /** The space a mark keeps from its door or window, and the tags keep from each other, drawing units. */
  gap: number;
  clear: number;
  /** When a mark carries a leader, as its type says, and the distance it is displaced from. */
  leader: LeaderMode;
  displaced: number;
  /** `MARK_LEADER_MAX_MM` in drawing units. */
  leaderMax: number;
  crop?: { min: Pt; max: Pt };
  /** The lines that run across the plan: its dashed ones and its sections' cut lines. */
  lines?: readonly { a: Pt; b: Pt }[];
}

interface Segment { a: Pt; b: Pt }

const leaderOf = (t: FitTag): Segment | null => {
  const a = t.tip && leaderStart(t.box, false, t.tip);
  return a && t.tip ? { a, b: t.tip } : null;
};
const lengthOf = (s: Segment | null): number => (s ? Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) : 0);

/** The new centre of each mark that moves, by its index in `marks`; `rooms` are the room tags, which stay. */
export function fitMarks(marks: readonly FitMark[], rooms: readonly FitTag[], scene: MarkFitScene): Map<number, Pt> {
  const tags: FitTag[] = [...marks, ...rooms];
  const leaders = tags.map(leaderOf);
  const moved = new Map<number, Pt>();
  // The tags on a grid; a tag that moved is added where it went, and its old box, no longer the tag's, is passed over.
  const index = new RectIndex<number>(Math.max(1e-6, ...tags.map((t) => Math.max(t.box.x1 - t.box.x0, t.box.y1 - t.box.y0))));
  tags.forEach((t, j) => index.add(t.box, j));
  const over = (i: number, box: Rect): boolean => {
    let hit = false;
    index.query(box, (r, j) => (hit = j !== i && tags[j].box === r));
    return hit;
  };
  const crosses = (i: number, l: Segment | null): boolean => !!l && tags.some((t, j) => j !== i && segmentHitsRect(t.box, l.a, l.b));
  const { lines = [] } = scene;
  const hit = (box: Rect): boolean => lines.length > 0 && linesThrough(box, lines) > 0;
  // A line along a tag's edge (a roof's outline over the wall face it stands against) does not run through it.
  const struck = (box: Rect): boolean => hit(growRect(box, -EDGE * Math.min(box.x1 - box.x0, box.y1 - box.y0)));
  // Twice: a mark with no place the first time may find one once its neighbours have moved.
  // The drawing does not change between the rounds: what it says of a mark's places is asked once.
  const placesOf = new Map<number, { reach: number; places: { c: Pt; clear?: boolean }[] }>();
  let again = true;
  for (let round = 0; round < 2 && again; round++) {
    again = false;
    // The ones over a tag first, then the longest leader first: it has the most to gain from the nearest place.
    const troubled = marks.map((_, i) => ({ i, isOver: over(i, tags[i].box), length: lengthOf(leaders[i]) })).filter((t) => t.isOver || crosses(t.i, leaders[t.i]) || struck(tags[t.i].box))
      .sort((p, q) => Number(q.isOver) - Number(p.isOver) || q.length - p.length || p.i - q.i);
    for (const { i } of troubled) {
      const mark = marks[i], box = tags[i].box, isOver = over(i, box);
      // A neighbour moved in this round may have left it clear.
      const isStruck = struck(box), inTrouble = isOver || crosses(i, leaders[i]);
      if (!inTrouble && !isStruck) continue;
      const w = box.x1 - box.x0, h = box.y1 - box.y0;
      const reach = isOver || isStruck ? Math.max(scene.leaderMax, lengthOf(leaders[i])) : lengthOf(leaders[i]);
      let known = placesOf.get(i);
      if (known?.reach !== reach) placesOf.set(i, known = { reach, places: placesRound(mark.ring, w, h, scene.gap, reach, { x: (mark.box.x0 + mark.box.x1) / 2, y: (mark.box.y0 + mark.box.y1) / 2 }).map((c) => ({ c })) });
      const { places } = known;
      const take = (offLines: boolean): boolean => places.some((place) => {
        const { c } = place;
        const at = rectAround(c, w, h), { crop } = scene;
        if (offLines && hit(growRect(at, scene.clear))) return false;
        if (crop && (at.x0 < crop.min.x || at.x1 > crop.max.x || at.y0 < crop.min.y || at.y1 > crop.max.y)) return false;
        if (over(i, growRect(at, scene.clear)) || !(place.clear ??= scene.clearOfDrawing(mark.id, c, w, h))) return false;
        const tip = leaderTip(scene.leader, at, mark.ring, scene.displaced);
        const leader = leaderOf({ box: at, ...(tip ? { tip } : {}) });
        if (lengthOf(leader) > reach + 1e-9 || crosses(i, leader)) return false;
        if (leaders.some((l, j) => j !== i && l && segmentHitsRect(at, l.a, l.b))) return false;
        tags[i] = { box: at, ...(tip ? { tip } : {}) };
        index.add(at, i);
        leaders[i] = leader;
        moved.set(i, c);
        again = true;
        return true;
      });
      if (!(lines.length > 0 && take(true)) && inTrouble) take(false);
    }
  }
  return moved;
}

/** The offsets to try along one axis: steps of `step` from the middle, then from `clear` (where the box stands its gap away) out to `reach` past it, both ways. */
function offsets(clear: number, reach: number, step: number): number[] {
  const out = [0];
  for (let v = step; v < clear; v += step) out.push(v, -v);
  for (let v = clear; v <= clear + reach; v += step) out.push(v, -v);
  return out;
}

/** The places of a `w` by `h` box round the bounds of `ring`, `gap` to `reach` from them, those on the side of the wall the mark is on (`from`) and no further off than it first, then the nearest (ties to the one nearest the middle, then the lower y, then the lower x). */
function placesRound(ring: readonly Pt[], w: number, h: number, gap: number, reach: number, from: Pt): Pt[] {
  const b = ringBounds(ring), step = Math.min(w, h) / 3;
  const mid = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  // How far from the middle the box starts to stand clear of the bounds, on each axis.
  const hx = (b.x1 - b.x0 + w) / 2, hy = (b.y1 - b.y0 + h) / 2;
  const xs = offsets(hx + gap, reach, step);
  const flat = b.x1 - b.x0 > b.y1 - b.y0;
  const depth = (c: Pt): number => (flat ? c.y - mid.y : c.x - mid.x), own = depth(from), half = flat ? (b.y1 - b.y0 + h) / 2 : (b.x1 - b.x0 + w) / 2;
  // A mark in line with its door or window, past its end, is on neither side.
  const beside = (c: Pt): number => (Math.abs(own) >= half && depth(c) * own > 0 && Math.abs(depth(c)) <= Math.abs(own) + step && Math.abs(depth(c)) >= half ? 0 : 1);
  const out: { c: Pt; d: number; m: number }[] = [];
  for (const y of offsets(hy + gap, reach, step)) for (const x of xs) {
    const d = Math.hypot(Math.max(0, Math.abs(x) - hx), Math.max(0, Math.abs(y) - hy));
    if (d >= gap - 1e-9 && d <= reach) out.push({ c: { x: mid.x + x, y: mid.y + y }, d, m: Math.hypot(x, y) });
  }
  return out.sort((p, q) => beside(p.c) - beside(q.c) || p.d - q.d || p.m - q.m || p.c.y - q.c.y || p.c.x - q.c.x).map((p) => p.c);
}
