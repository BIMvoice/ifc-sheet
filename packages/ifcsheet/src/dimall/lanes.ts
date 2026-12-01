/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where the strings of one side of a building stand relative to each other. Each facade plans its strings from its own
 * face, so a recess 0.8 m deep has its second string 25 mm from the first string of the front it opens in (bloc-p4:
 * 2.000 and 2.025 out), and both print on one line. Two strings that run beside each other stand a step apart, whichever
 * facade each belongs to; one that would only repeat a string it stands beside is left out. Pure.
 */

/** A string in its side's frame: the points it measures between along the side, ascending, and where its line is across. */
export interface Lane {
  points: readonly number[];
  line: number;
}

/** Strings whose runs overlap by less than this (metres) follow each other on one line, like the wings of one front. */
const ABUT = 0.01;
/** Two strings measure the same when their points are within this (metres): under a tenth of the centimetre the figures print. */
const SAME_POINT = 0.0005;
/** A step computed two ways differs by less than this (metres). */
const EPS = 1e-6;

const overlapping = (a: readonly number[], b: readonly number[]): boolean => Math.min(a[a.length - 1], b[b.length - 1]) - Math.max(a[0], b[0]) > ABUT;

/** The first line from `line` outward on which a string through `points` stands `step` clear of every string in `taken` it runs beside. */
export function freeLine(taken: readonly Lane[], points: readonly number[], line: number, step: number): number {
  const beside = taken.filter((t) => overlapping(t.points, points));
  let at = line;
  for (;;) {
    const inWay = beside.filter((t) => Math.abs(t.line - at) < step - EPS);
    if (inWay.length === 0) return at;
    at = Math.max(...inWay.map((t) => t.line)) + step;
  }
}

/**
 * Whether a string among those that were in the way of one moved out from the line `from` to the line `to` already
 * measures exactly `points`: it would print the same figures at the same places, next to them.
 */
export function repeats(taken: readonly Lane[], points: readonly number[], from: number, to: number, step: number): boolean {
  return taken.some((t) => t.line > from - step + EPS && t.line < to + EPS && t.points.length === points.length && t.points.every((p, i) => Math.abs(p - points[i]) <= SAME_POINT));
}
