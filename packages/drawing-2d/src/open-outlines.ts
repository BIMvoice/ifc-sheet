/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the cut outlines of a mesh that is not closed still enclose.
 *
 * A mesh with a face missing (a scan, a surface model) cuts into chains that do not come back to where they start. Closing
 * such a chain with a straight line fills whatever lies between its ends: for a wall round the corner of a room, the room.
 * So an outline is filled only where it closes: by itself, across a gap no wider than {@link CLOSE_GAP_M}, from pieces whose
 * ends miss each other by no more than {@link JOIN_GAP_M}, or without a line that hangs loose from it or lies on it twice.
 * The rest is left to its lines.
 */

import type { Point2D } from './types.js';
import { point2DDistance, polygonSignedArea } from './math.js';
import { SegmentEnds, type ChainSegment } from './segment-ends.js';

/** The widest gap, in metres, one outline is closed across: 0.4 mm on paper at 1:50, less than the pen of a cut line. */
export const CLOSE_GAP_M = 0.02;

/** Ends of two pieces this near, in metres, are one corner that was not modelled exactly. */
export const JOIN_GAP_M = 0.001;

/** Cut segments chained end to end. */
export interface Chain {
  points: Point2D[];
  /** The segment between each point and the next, by its place in the segments chained; -1 where a gap is bridged. */
  members: number[];
  closed: boolean;
}

/** Whether `chain` is no outline: it does not come back to its start, or only along the same line. */
export const isOpen = (chain: Chain): boolean => !chain.closed || chain.points.length < 3;

/** Whether `points`, closed with a straight line, enclose anything: a flat chain does not. */
export const encloses = (points: Point2D[]): boolean => points.length >= 3 && Math.abs(polygonSignedArea(points)) > 1e-9;

/**
 * The loops the open chains `open` close into, and the segments (as in `Chain.members`) of what stays open. `tolerance` is
 * the builder's own for one vertex; `chainsOf` chains segments as the builder does.
 */
export function closeOutlines(
  open: readonly Chain[], tolerance: number, chainsOf: (segments: ChainSegment[]) => Chain[], tick?: () => void,
): { loops: Point2D[][]; left: number[] } {
  const loops: Point2D[][] = [];
  const lines = new Map<string, { segment: ChainSegment; members: number[] }>();
  // Two faces on one place cut the same line twice: it is one line. The cells are set off the round numbers corners lie on.
  const cell = (p: Point2D) => `${Math.floor(p.x / (2 * tolerance) + 0.382)},${Math.floor(p.y / (2 * tolerance) + 0.382)}`;
  const pieces = joinedAcrossGaps(open.filter((chain) => !chain.closed), Math.max(JOIN_GAP_M, tolerance), tick);
  for (const chain of [...pieces, ...open.filter((c) => c.closed).map((c) => ({ ...c, points: [...c.points, c.points[0]] }))]) {
    if (chain.closed && encloses(chain.points)) { loops.push(chain.points); continue; }
    chain.members.forEach((member, k) => {
      if (member < 0) return;
      const start = chain.points[k], end = chain.points[k + 1];
      const key = [cell(start), cell(end)].sort().join(' ');
      const line = lines.get(key);
      if (line) line.members.push(member);
      else lines.set(key, { segment: { start, end, used: false }, members: [member] });
    });
  }

  const all = [...lines.values()];
  dropLooseLines(all.map((l) => l.segment), tolerance, tick);
  const tight = all.filter((l) => !l.segment.used);
  const filled = new Set<number>();
  for (const chain of chainsOf(tight.map((l) => l.segment))) {
    for (let loop = takeLoop(chain, tolerance); loop; loop = takeLoop(chain, tolerance)) {
      loops.push(loop.points);
      for (const k of loop.members) for (const member of tight[k].members) filled.add(member);
    }
  }
  return { loops, left: all.flatMap((l) => l.members).filter((member) => !filled.has(member)) };
}

/**
 * Takes off `chain` a loop it closes, or null: all of a closed chain, or what lies between an end and the place the chain
 * passed there before (two lines between the same corners are walked there and back, so the chain ends on itself).
 */
function takeLoop(chain: Chain, tolerance: number): Pick<Chain, 'points' | 'members'> | null {
  const { points, members } = chain;
  if (chain.closed) {
    chain.closed = false;
    if (encloses(points)) return { points: points.splice(0), members: members.splice(0) };
  }
  for (let turn = 0; turn < 2 && points.length > 3; turn++) {
    const end = points[points.length - 1];
    const from = points.findIndex((p, i) => i < points.length - 3 && point2DDistance(p, end) < tolerance);
    if (from !== -1 && encloses(points.slice(from, -1))) return { points: points.splice(from + 1), members: members.splice(from) };
    points.reverse();
    members.reverse();
  }
  return null;
}

/** `chains` joined where an end lies within `gap` of another's; closed where the ends of what that makes are near enough. */
function joinedAcrossGaps(chains: readonly Chain[], gap: number, tick?: () => void): Chain[] {
  const spans = chains.map((c): ChainSegment => ({ start: c.points[0], end: c.points[c.points.length - 1], used: false }));
  const ends = new SegmentEnds(spans, gap);
  const out: Chain[] = [];
  for (let first = ends.firstUnused(); first !== -1; first = ends.firstUnused()) {
    spans[first].used = true;
    const points = [...chains[first].points], members = [...chains[first].members];
    const closes = (within = gap) => points.length >= 3 && point2DDistance(points[0], points[points.length - 1]) < within;
    // From the chain's end as far as it goes, then from its start.
    for (const turn of [false, true]) {
      if (closes()) break;
      if (turn) { points.reverse(); members.reverse(); }
      for (let at = ends.nearest(points[points.length - 1]); at !== -1 && !closes(); at = ends.nearest(points[points.length - 1])) {
        tick?.();
        spans[at].used = true;
        const tail = points[points.length - 1];
        const forward = point2DDistance(spans[at].start, tail) <= point2DDistance(spans[at].end, tail);
        const next = chains[at];
        members.push(-1);
        for (let k = 0; k < next.points.length; k++) points.push(next.points[forward ? k : next.points.length - 1 - k]);
        for (let k = 0; k < next.members.length; k++) members.push(next.members[forward ? k : next.members.length - 1 - k]);
      }
    }
    out.push({ points, members, closed: closes(Math.max(CLOSE_GAP_M, gap)) });
  }
  return out;
}

/** Marks as used every segment that leads nowhere: one with an end no other segment meets, then what it leaves loose. */
function dropLooseLines(segments: ChainSegment[], tolerance: number, tick?: () => void): void {
  const ends = new SegmentEnds(segments, tolerance);
  const check = segments.map((_, i) => i);
  for (let i = check.pop(); i !== undefined; i = check.pop()) {
    const segment = segments[i];
    if (segment.used) continue;
    tick?.();
    segment.used = true; // so that it does not find itself
    const met = [ends.nearest(segment.start), ends.nearest(segment.end)];
    if (met[0] !== -1 && met[1] !== -1) { segment.used = false; continue; }
    for (const other of met) if (other !== -1) check.push(other);
  }
}
