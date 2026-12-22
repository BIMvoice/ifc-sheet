/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The merge of lines on one line (`line-overlap.ts`) as numbers in and numbers out: the lines packed into typed arrays, and a
 * plan of what each line that gave something up is left with. It reads no style object and no drawing, so it can run in a
 * worker, its arrays handed over rather than copied: a large model's heaviest views merge for a quarter of a second each, and
 * the page stood still for it.
 *
 * `withoutOverlaps` itself is pack, `overlapPlan`, apply, so the command line, the engine's sheets and a worker run this one
 * loop. The coordinates are doubles (`Float64Array`) from end to end and the arithmetic is the merge's own, in its order: the
 * pieces are the same to the last bit wherever the plan was made.
 */

import { coveredSpans, lineAt, pointAt, register, uncovered, whole, type Grid, type Line } from './line-overlap-grid.js';

/** A line the view draws, with two ends: only such a line is merged and covers anything. */
export const LINE_DRAWN = 1;
/** A line restyled on its own (#189): first in rank. */
export const LINE_RESTYLED = 2;
/** A line's mark holds the rank of its kind (cut 0, seen 1, hidden 2) above its two flags. */
export const LINE_RANK_SHIFT = 2;

/** What the merge reads of a list of styled lines, in the list's order. */
export interface PackedLines {
  /** Four doubles a line: its start's x and y, then its end's. Zeros for a line that is not drawn. */
  ends: Float64Array;
  /** A line's pen weight: the heavier pen goes first within a kind. */
  weight: Float64Array;
  /** A line's flags (`LINE_DRAWN`, `LINE_RESTYLED`) and the rank of its kind (`LINE_RANK_SHIFT`). */
  marks: Uint8Array;
}

/** What the merge changes: the lines that gave something up, and the pieces left of each. A line it does not name is kept whole. */
export interface OverlapPlan {
  /** How many lines the plan was made for. */
  count: number;
  /** The lines that gave something up, by their place in the list. */
  changed: Uint32Array;
  /** How many pieces are left of each of `changed`; none for a line wholly covered. */
  kept: Uint32Array;
  /** Four doubles a piece, as `PackedLines.ends`, the pieces of the first changed line first. */
  pieces: Float64Array;
}

/** The typed arrays of a packed list or a plan, to hand to a worker or back without copying. */
export const buffersOf = (data: PackedLines | OverlapPlan): ArrayBuffer[] =>
  ('ends' in data ? [data.ends, data.weight, data.marks] : [data.changed, data.kept, data.pieces]).map((a) => a.buffer as ArrayBuffer);

/**
 * What each line of `packed` keeps once what lies on a line before it in rank is taken away. The lines are taken in rank order:
 * a line restyled on its own first, then cut, seen, hidden, the heavier pen first within a kind, and the list's order last.
 */
export function overlapPlan(packed: PackedLines): OverlapPlan {
  const { ends, weight, marks } = packed;
  const count = marks.length;
  const geo: (Line | null)[] = new Array(count);
  for (let i = 0; i < count; i++) geo[i] = marks[i] & LINE_DRAWN ? lineAt(ends[i * 4], ends[i * 4 + 1], ends[i * 4 + 2], ends[i * 4 + 3]) : null;
  // Each line's place in the rank, read once: the sort compares every line a dozen times and more.
  const own = new Uint8Array(count), rank = new Uint8Array(count);
  const order: number[] = new Array(count);
  for (let i = 0; i < count; i++) { own[i] = marks[i] & LINE_RESTYLED ? 0 : 1; rank[i] = marks[i] >> LINE_RANK_SHIFT; order[i] = i; }
  order.sort((i, j) => own[i] - own[j] || rank[i] - rank[j] || weight[j] - weight[i] || i - j);
  const grid: Grid = new Map();
  const changed: number[] = [], kept: number[] = [], pieces: number[] = [];
  for (const i of order) {
    const g = geo[i];
    if (!g) continue;
    // What the lines kept so far cover of this one.
    const spans = coveredSpans(grid, g);
    register(grid, g);
    if (!spans.length) continue;
    const left = uncovered(0, g.len, spans);
    if (whole(left, g)) continue;
    changed.push(i);
    kept.push(left.length);
    for (const [a, b] of left) {
      const start = pointAt(g, a), end = pointAt(g, b);
      pieces.push(start.x, start.y, end.x, end.y);
    }
  }
  return { count, changed: Uint32Array.from(changed), kept: Uint32Array.from(kept), pieces: Float64Array.from(pieces) };
}
