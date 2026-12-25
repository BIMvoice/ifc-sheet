/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The finishes among a plan's walls: a coat of plaster modelled as a wall element of its own, lying on the wall it
 * covers. A plan dimensions the wall. Read as a wall, each coat put its own faces in the inner string (0.03, 0.05) and
 * its own axis in the middle one (0.19 beside every cross wall of bloc-p4). A coat still shapes the outline: the
 * building is measured over its finished faces. Pure, in the walls' frame.
 */

import type { Box } from './outline.js';

/** A coat is no thicker than this (metres); a thin partition is thicker, or stands on its own. */
const COAT = 0.05;
/** The wall a coat covers is at least this many times as thick. */
const THICKER = 2;
/** A coat lies on its wall, or stands clear of it by no more than this (metres): bloc-p4 draws a 25 mm coat up to 50 mm off. */
const CLEAR = 0.06;
/** How far in from a coat's outer face (metres) the wall it covers can begin. */
export const COATED = COAT + CLEAR;
/** Edges this close (metres) are one edge. */
const TOUCH = 0.01;

/** Whether `c` lies along `w`, across the axis `t`: beside it, thinner, and with some of its length next to it. */
function covers(c: Box, w: Box, horizontal: boolean): boolean {
  const [l, t] = horizontal ? (['x', 'y'] as const) : (['y', 'x'] as const);
  const thick = c[`${t}1`] - c[`${t}0`], wall = w[`${t}1`] - w[`${t}0`];
  if (thick > COAT + 1e-6 || wall < THICKER * thick) return false;
  const length = c[`${l}1`] - c[`${l}0`], run = w[`${l}1`] - w[`${l}0`];
  // A coat runs along its wall: across the end of one it would be a wall that the other stops against.
  if (length < thick || run < wall) return false;
  const gap = Math.max(c[`${t}0`] - w[`${t}1`], w[`${t}0`] - c[`${t}1`]);
  return gap >= -TOUCH && gap <= CLEAR && Math.min(c[`${l}1`], w[`${l}1`]) - Math.max(c[`${l}0`], w[`${l}0`]) > TOUCH;
}

/** The boxes that are walls, and those that are only the finish of one of them. */
export function splitCoats(boxes: readonly Box[]): { bare: Box[]; coats: Box[] } {
  const bare: Box[] = [], coats: Box[] = [];
  for (const c of boxes) (boxes.some((w) => w !== c && (covers(c, w, true) || covers(c, w, false))) ? coats : bare).push(c);
  return { bare, coats };
}
