/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Walls the plan cuts shorter than they are. Under a pitched roof the cut meets a gable wall where the roof comes down on it, and the
 * walls under the eaves lie below the cut: read off the cut, an attic is as long as its clear width at 1.20 m (7.58 on a house 10.00
 * deep), and the other way it has no length at all. The ends of such a wall are read off its body, and two that face each other give
 * the length of the sides between them.
 */

import type { Pt } from '../draft-types.js';
import { inFacade, type Facade } from './facades.js';
import { boxOf, mainDirection, ringOnAxes, rotate, unionBox, type Box } from './outline.js';
import type { PlanPart } from './types.js';

/** A body longer than its cut by less than this (metres) ends where the cut does. */
const LONGER = 0.05;
/** A wall this near (metres) to the end of another meets it there. */
const MEETS = 0.03;
const ON_AXES_DEG = 0.1;

export interface ShortCut {
  /** The wall as it is cut and as it stands, in the walls' frame. */
  cut: Box;
  whole: Box;
  /** It runs along x. */
  horizontal: boolean;
}

const corners = (b: Box): Pt[] => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
const runsAlongX = (b: Box): boolean => b.x1 - b.x0 >= b.y1 - b.y0;

/** The corners, seen from above, of a wall that is longer than the `rings` it is cut in; undefined for one cut whole. */
export function longerThanCut(rings: readonly (readonly Pt[])[], body: readonly Pt[]): Pt[] | undefined {
  if (body.length === 0) return undefined;
  const angle = mainDirection(rings);
  const turned = (p: Pt) => rotate(p, -angle);
  const cut = rings.map((r) => boxOf(r.map(turned))).reduce(unionBox), all = boxOf(body.map(turned));
  const whole = runsAlongX(cut) ? { ...cut, x0: Math.min(cut.x0, all.x0), x1: Math.max(cut.x1, all.x1) } : { ...cut, y0: Math.min(cut.y0, all.y0), y1: Math.max(cut.y1, all.y1) };
  const longer = whole.x1 - whole.x0 - (cut.x1 - cut.x0) + (whole.y1 - whole.y0) - (cut.y1 - cut.y0);
  return longer > LONGER ? corners(whole).map((p) => rotate(p, angle)) : undefined;
}

/** The walls of the plan that go on past a free end of their cut. Where another wall meets the end, that corner is the building's: what runs on below the cut there is a parapet or a garden wall. */
export function shortCuts(parts: readonly PlanPart[], angle: number): ShortCut[] {
  const walls = parts.filter((p) => p.kind === 'wall' && p.rings.length > 0).map((part) => ({ part, boxes: part.rings.map((r) => boxOf(r.map((p) => rotate(p, -angle)))) }));
  return walls.flatMap(({ part, boxes }) => {
    const body = part.body?.map((p) => rotate(p, -angle));
    if (!body || ![body, ...part.rings.map((r) => r.map((p) => rotate(p, -angle)))].every((r) => ringOnAxes(r, ON_AXES_DEG))) return [];
    const cut = boxes.reduce(unionBox), horizontal = runsAlongX(cut), whole = boxOf(body);
    const met = (end: Box) => walls.some((w) => w.part !== part && w.boxes.some((b) => b.x0 <= end.x1 + MEETS && b.x1 >= end.x0 - MEETS && b.y0 <= end.y1 + MEETS && b.y1 >= end.y0 - MEETS));
    const out = { ...cut };
    if (horizontal) {
      if (!met({ ...cut, x1: cut.x0 })) out.x0 = whole.x0;
      if (!met({ ...cut, x0: cut.x1 })) out.x1 = whole.x1;
    } else {
      if (!met({ ...cut, y1: cut.y0 })) out.y0 = whole.y0;
      if (!met({ ...cut, y0: cut.y1 })) out.y1 = whole.y1;
    }
    return out.x1 - out.x0 + out.y1 - out.y0 - (cut.x1 - cut.x0) - (cut.y1 - cut.y0) > LONGER ? [{ cut, whole: out, horizontal }] : [];
  });
}

/** Where the cut ends and the wall goes on, in drawing space: no outer string measures to such a point. */
export function cutOffAt(parts: readonly PlanPart[], angle: number): Pt[] {
  return shortCuts(parts, angle).flatMap(({ cut, whole }) => corners(cut).filter((p) => (p.x === cut.x0 ? whole.x0 !== cut.x0 : whole.x1 !== cut.x1) || (p.y === cut.y0 ? whole.y0 !== cut.y0 : whole.y1 !== cut.y1)).map((p) => rotate(p, angle)));
}

/** The facade `f`, as long as the walls on it stand where its end is the end of a cut. */
export function wholeFacade(f: Facade, cuts: readonly ShortCut[]): Facade {
  let { s0, s1 } = f;
  for (const c of cuts) {
    const cut = inFacade(f, c.cut), whole = inFacade(f, c.whole);
    if (Math.abs(cut.d1 - f.D) > LONGER) continue;
    if (Math.abs(cut.s0 - f.s0) <= LONGER) s0 = Math.min(s0, whole.s0);
    if (Math.abs(cut.s1 - f.s1) <= LONGER) s1 = Math.max(s1, whole.s1);
  }
  return { ...f, s0, s1 };
}

/** The sides between the two outermost of the walls cut short that run the same way, where both go on to the same line below the cut: a wall under the eaves stands there, and the plan cuts nothing of it. */
export function sidesBetween(cuts: readonly ShortCut[]): Facade[] {
  const out: Facade[] = [];
  for (const horizontal of [false, true]) {
    const walls = cuts.filter((c) => c.horizontal === horizontal);
    for (const way of [-1, 1]) {
      const n = horizontal ? { x: way, y: 0 } : { x: 0, y: way };
      const probe: Facade = { n, u: { x: -n.y || 0, y: n.x || 0 }, D: 0, s0: 0, s1: 0 };
      const seen = walls.map((c) => ({ whole: inFacade(probe, c.whole), cut: inFacade(probe, c.cut) })).sort((a, b) => a.whole.s0 - b.whole.s0);
      const first = seen[0], last = seen[seen.length - 1];
      if (seen.length < 2 || first.whole.s1 >= last.whole.s0 || Math.abs(first.whole.d1 - last.whole.d1) > LONGER) continue;
      if (first.whole.d1 - first.cut.d1 <= LONGER || last.whole.d1 - last.cut.d1 <= LONGER) continue;
      out.push({ ...probe, D: Math.max(first.whole.d1, last.whole.d1), s0: first.whole.s0, s1: last.whole.s1 });
    }
  }
  return out;
}
