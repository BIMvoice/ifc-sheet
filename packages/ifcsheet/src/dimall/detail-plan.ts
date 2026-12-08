/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL on a detail at a detail scale (1:50 and finer): what a plan at 1:100 leaves out. Each wall, slab or roof the cut passes
 * through gets one chain across its thickness (a figure per layer, the whole thickness on a second line); each door or window gets
 * the depth of its reveal; and on a section or elevation the sill and head heights from the finished floor. The strings are
 * DIMALL's own (`PlannedString`), drawn and kept clear of tags and of one another by the same code (`apply.ts`); every string,
 * its extension lines and its figure stand inside the detail's crop.
 */

import type { Pt } from '../draft-types.js';
import { TOUCH, distinct, extentOf, fromFrame, intersects, stacksOf, type DetailKind, type Extent, type Frame, type Stack } from './detail-geom.js';
import { boxOf, type Box } from './outline.js';
import { STEP_MM } from './plan.js';
import type { DimensionPlan, PlannedString, PlanPart } from './types.js';

/** Paper millimetres from the cut to the first string of a detail: closer than a plan's, which has tags between. */
export const DETAIL_FIRST_MM = 12;

export interface DetailInputs {
  /** The area of the source view the detail shows, drawing space. */
  crop: { min: Pt; max: Pt };
  kind: DetailKind;
  /** On a section or elevation: where the finished floors are, in the drawing's y. */
  floors?: readonly number[];
  /** +1 when the drawing's y grows with the height, -1 when it shrinks; default +1. */
  up?: 1 | -1;
  /** The screen's signs the figures are laid out for; default a plan's. */
  frame?: { up: 1 | -1; right: 1 | -1 };
}

export interface DetailSettings {
  paperUnit: number;
  textHeight: number;
  firstMm?: number;
  /** Boxes of what the view carries already (tags, notes), drawing space. */
  clear?: readonly Box[];
}

/** How far a jamb may reach into an opening for a reveal to be read at it (metres). */
const JAMB_MAX = 0.3;
/** A part's end lies against another's within this (metres). */
const ADJOIN = 0.06;
/** The floor a sill is measured from stands at or below it, give or take this (metres). */
const FLOOR_TOL = 0.02;

const round3 = (n: number) => +n.toFixed(3) + 0;

interface Run {
  strings: PlannedString[];
  dropped: number;
}

/** The strings a detail of a cut through `parts` carries. */
export function planDetailDimensions(parts: readonly PlanPart[], detail: DetailInputs, s: DetailSettings): DimensionPlan {
  const h = s.textHeight, pad = 0.4 * h;
  const first = (s.firstMm ?? DETAIL_FIRST_MM) * s.paperUnit, step = STEP_MM * s.paperUnit;
  const crop: Box = { x0: detail.crop.min.x, y0: detail.crop.min.y, x1: detail.crop.max.x, y1: detail.crop.max.y };
  const inCrop = (b: Box) => b.x0 >= crop.x0 - 1e-6 && b.y0 >= crop.y0 - 1e-6 && b.x1 <= crop.x1 + 1e-6 && b.y1 <= crop.y1 + 1e-6;
  const through = new Set(detail.kind === 'plan' ? ['wall'] : ['wall', 'slab', 'roof']);
  const stacks = parts.filter((p) => through.has(p.kind)).flatMap((p) => stacksOf(p, detail.kind, crop));
  const openings = parts.filter((p) => (p.kind === 'door' || p.kind === 'window') && p.rings.some((r) => intersects(boxOf(r), crop)));
  const out: Run = { strings: [], dropped: 0 };
  // What a chain may not stand over: the outlines of the cut, in drawing space, and the boxes the view carries; then the chains already placed.
  const solids = parts.flatMap((p) => p.rings.map((r) => ({ part: p, box: boxOf(r) })));
  const placed: Box[] = [];
  const free = (region: Box, own: ReadonlySet<PlanPart>) => inCrop(region) && !solids.some((o) => !own.has(o.part) && intersects(region, o.box, 1e-4)) && !(s.clear ?? []).some((c) => intersects(region, c)) && !placed.some((q) => intersects(region, q, pad));
  const regionOf = (f: Frame, sEnd: number, dir: 1 | -1, reach: number, t0: number, t1: number): Box => boxOf([fromFrame(f, sEnd, t0 - pad), fromFrame(f, sEnd + dir * reach, t0 - pad), fromFrame(f, sEnd + dir * reach, t1 + pad), fromFrame(f, sEnd, t1 + pad)]);
  const regionAt = (x: number, dir: 1 | -1, reach: number, y0: number, y1: number): Box => ({ x0: Math.min(x, x + dir * reach), x1: Math.max(x, x + dir * reach), y0: y0 - pad, y1: y1 + pad });
  const key = (kind: string, f: Frame, sEnd: number, dir: number, t0: number, id: number) => {
    const o = fromFrame(f, dir, 0);
    return `${kind}:${round3(o.x)},${round3(o.y)},${round3(sEnd)},${round3(t0)}@${id}`;
  };

  // 1. The layers of each wall, slab or roof: at an end of one of its pieces that stands free in the crop. One chain per element.
  const done = new Set<PlanPart>();
  for (const st of stacks) {
    if (done.has(st.part)) continue;
    const layered = st.edges.length > 2;
    const reach = (layered ? first + step : first) + 3 * h;
    const ends: (1 | -1)[] = [-1, 1];
    for (const dir of ends) {
      const sEnd = dir === 1 ? st.s1 : st.s0;
      const [a, b] = [fromFrame(st.f, sEnd, st.t0), fromFrame(st.f, sEnd, st.t1)];
      const region = regionOf(st.f, sEnd, dir, reach, st.t0, st.t1);
      if (!inCrop(boxOf([a, b])) || !free(region, new Set([st.part]))) continue;
      const at = (t: number) => fromFrame(st.f, sEnd, t);
      const base = { along: fromFrame(st.f, 0, 1), outward: fromFrame(st.f, dir, 0), measures: [] as null[] };
      if (layered) out.strings.push({ ...base, key: key('layers', st.f, sEnd, dir, st.t0, st.part.id), kind: 'inner', points: st.edges.map(at), offset: first, measures: st.edges.slice(1).map(() => null) });
      out.strings.push({ ...base, key: key('thickness', st.f, sEnd, dir, st.t0, st.part.id), kind: 'overall', points: [at(st.t0), at(st.t1)], offset: layered ? first + step : first, measures: [null] });
      placed.push(region);
      done.add(st.part);
      break;
    }
  }
  out.dropped = new Set(stacks.map((st) => st.part)).size - done.size;

  // 2. The reveal of each door or window: from the face of the wall to the frame and on to the other face, at an end of the wall it stands in.
  for (const op of openings) {
    if (detail.kind === 'elevation') break;
    const revealed = revealOf(op, stacks, h);
    for (const r of revealed) {
      const region = regionOf(r.stack.f, r.sEnd, r.dir, r.offset + 2.5 * h, r.stack.t0, r.stack.t1);
      if (!free(region, new Set([op, r.stack.part]))) continue;
      const at = (t: number) => fromFrame(r.stack.f, r.sEnd, t);
      // Each side's depth, wall face to frame, is a string of its own: the frame's own depth between them is too small to read at a chain's side.
      for (const span of r.spans) out.strings.push({ key: key('reveal', r.stack.f, r.sEnd, r.dir, r.stack.t0, op.id), kind: 'inner', along: fromFrame(r.stack.f, 0, 1), outward: fromFrame(r.stack.f, r.dir, 0), points: span.map(at), offset: r.offset, measures: [null] });
      placed.push(region);
      break;
    }
  }

  // 3. On a section or an elevation, the sill and the head of each opening from the finished floor.
  if (detail.kind !== 'plan') for (const op of openings) heightsOf(op, stacks, detail, first, h, free, step, regionAt, (str, region) => { out.strings.push(str); placed.push(region); });
  return { strings: out.strings, ...(detail.frame ? { frame: detail.frame } : {}), skippedFacades: 0, droppedStrings: out.dropped, droppedOpenings: 0, angle: 0, outline: [] };
}

interface Reveal { stack: Stack; sEnd: number; dir: 1 | -1; offset: number; spans: [number, number][] }

/** Where the opening `op` meets the end of a wall piece, with the faces its frame stands at across the wall and how far its jamb reaches. */
function revealOf(op: PlanPart, stacks: readonly Stack[], h: number): Reveal[] {
  const out: Reveal[] = [];
  for (const st of stacks) {
    if (st.part.kind !== 'wall') continue;
    const ex: Extent[] = op.rings.map((r) => extentOf(r, st.f));
    const [os0, os1] = [Math.min(...ex.map((e) => e.s0)), Math.max(...ex.map((e) => e.s1))];
    const [ot0, ot1] = [Math.min(...ex.map((e) => e.t0)), Math.max(...ex.map((e) => e.t1))];
    if (ot0 < st.t0 - 0.01 || ot1 > st.t1 + 0.01 || ot1 - ot0 < 0.002) continue;
    for (const dir of [-1, 1] as const) {
      const sEnd = dir === 1 ? st.s1 : st.s0;
      // The opening begins where the wall piece ends, and runs on past it.
      if (dir === 1 ? Math.abs(os0 - sEnd) > ADJOIN || os1 <= sEnd : Math.abs(os1 - sEnd) > ADJOIN || os0 >= sEnd) continue;
      // From each face of the wall to the frame, where the frame stands back from it.
      const spans: [number, number][] = [];
      if (ot0 - st.t0 > TOUCH) spans.push([st.t0, ot0]);
      if (st.t1 - ot1 > TOUCH) spans.push([ot1, st.t1]);
      if (spans.length === 0) continue;
      const jamb = Math.max(0, ...ex.filter((e) => (dir === 1 ? e.s0 <= sEnd + 0.03 : e.s1 >= sEnd - 0.03)).map((e) => (dir === 1 ? e.s1 - sEnd : sEnd - e.s0)));
      out.push({ stack: st, sEnd, dir, offset: Math.max(Math.min(jamb, JAMB_MAX) + h, 2 * h), spans });
    }
  }
  return out;
}

/** The sill and head heights of `op` from the floor below it: one chain up the side of its wall, or of the opening itself where no wall is cut. */
function heightsOf(
  op: PlanPart, stacks: readonly Stack[], detail: DetailInputs, first: number, h: number,
  free: (region: Box, own: ReadonlySet<PlanPart>) => boolean,
  step: number,
  regionAt: (x: number, dir: 1 | -1, reach: number, y0: number, y1: number) => Box,
  add: (s: PlannedString, region: Box) => void,
): void {
  const up = detail.up ?? 1;
  const b = op.rings.map(boxOf).reduce((m, r) => ({ x0: Math.min(m.x0, r.x0), y0: Math.min(m.y0, r.y0), x1: Math.max(m.x1, r.x1), y1: Math.max(m.y1, r.y1) }));
  const [low, high] = up === 1 ? [b.y0, b.y1] : [b.y1, b.y0];
  const floor = (detail.floors ?? []).filter((y) => (y - low) * up <= FLOOR_TOL).sort((x, y) => (y - x) * up)[0];
  if (floor === undefined) return;
  const ys = distinct([floor, low, high]);
  if (ys.length < 2) return;
  // The faces of the wall the opening is in (the pieces above and below it), else the sides of the opening.
  const boxes = stacks.filter((st) => st.part.kind === 'wall').map((st) => ({ part: st.part, box: boxOf(st.rings.flat()) }));
  const near = (a: number, c: number) => Math.abs(a - c) <= ADJOIN;
  const hosts = boxes.filter(({ box: w }) => w.x1 > b.x0 && w.x0 < b.x1 && (near(w.y0, b.y1) || near(w.y1, b.y0) || near(w.y0, b.y0) || near(w.y1, b.y1)));
  const faces: [number, 1 | -1][] = hosts.length > 0
    ? [[Math.max(...hosts.map((w) => w.box.x1)), 1], [Math.min(...hosts.map((w) => w.box.x0)), -1]]
    : [[b.x1, 1], [b.x0, -1]];
  // The chain up from the floor (sill, then the opening's height), and beside it the head's height from the floor in one figure.
  const head = ys.length > 2 ? [ys[0], ys[ys.length - 1]] : [];
  const reach = (head.length ? first + step : first) + 3 * h;
  for (const [x, dir] of faces) {
    const region = regionAt(x, dir, reach, ys[0], ys[ys.length - 1]);
    if (!free(region, new Set([op, ...hosts.map((w) => w.part)]))) continue;
    const [sx, sy] = [`${round3(dir)},${round3(x)}`, `${round3(ys[0])}`];
    const string = (kind: 'inner' | 'overall', name: string, values: number[], offset: number): PlannedString => ({ key: `${name}:${sx},${sy}@${op.id}`, kind, along: { x: 0, y: 1 }, outward: { x: dir, y: 0 }, points: values.map((y): Pt => ({ x, y })), offset, measures: values.slice(1).map(() => null) });
    add(string('inner', 'heights', ys, first), region);
    if (head.length) add(string('overall', 'head', head, first + step), region);
    return;
  }
}
