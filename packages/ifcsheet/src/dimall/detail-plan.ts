/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL on a detail at a detail scale (1:50 and finer): what a plan at 1:100 leaves out. Each wall, slab or roof the cut passes
 * through gets one chain across its thickness (a figure per layer, the whole thickness on a second line); each door or window gets
 * the depth of its reveal; and on a section or elevation the sill and head heights from the finished floor. The strings are
 * DIMALL's own (`PlannedString`), drawn and kept clear of tags and of one another by the same code (`apply.ts`); every string,
 * its extension lines and its figure stand inside the detail's crop. At 1:20 and finer a chain also locates the structural layer from
 * the nearer face, moves out a line or two to clear another, and is laid across an element none of whose ends stands free in the crop.
 */

import type { Pt } from '../draft-types.js';
import { distinct, extentOf, fromFrame, intersects, stacksOf, TOUCH, type DetailKind, type Extent, type Frame, type Stack } from './detail-geom.js';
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

/** A part's end lies against another's within this (metres). */
const ADJOIN = 0.06;
/** The floor a sill is measured from stands at or below it, give or take this (metres). */
const FLOOR_TOL = 0.02;

const round3 = (n: number) => +n.toFixed(3) + 0;

/** The scale a detail also locates its structure and lays a chain across what it cannot reach the end of: 1:20 and finer. */
const FINE_DETAIL_SCALE = 20;

/** Whether a detail drawn at `paperUnit` drawing units per paper millimetre is at 1:20 or finer. */
const isFineDetail = (paperUnit: number): boolean => paperUnit <= FINE_DETAIL_SCALE / 1000 + 1e-9;

/**
 * Where the structural layer stands across an element of these layer `edges`: from the nearer face to the layer's near and far faces.
 * The structural layer is the thickest; none when two are equally thick, when the element has fewer than three layers, or when it stands
 * at a face (the layer chain locates it already).
 */
export function structureOf(edges: readonly number[]): number[] | null {
  if (edges.length < 4) return null;
  const widths = edges.slice(1).map((e, i) => e - edges[i]);
  const most = Math.max(...widths);
  const at = widths.findIndex((w) => w === most);
  if (widths.some((w, i) => i !== at && Math.abs(w - most) <= TOUCH / 5)) return null;
  if (at === 0 || at === widths.length - 1) return null;
  const [t0, t1] = [edges[0], edges[edges.length - 1]];
  return edges[at] - t0 <= t1 - edges[at + 1] ? [t0, edges[at], edges[at + 1]] : [edges[at], edges[at + 1], t1];
}

const cropRing = (c: Box): Pt[] => [{ x: c.x0, y: c.y0 }, { x: c.x1, y: c.y0 }, { x: c.x1, y: c.y1 }, { x: c.x0, y: c.y1 }];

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
  // At 1:20 and finer a chain also locates the structural layer from a face, moves out a line or two to clear another, and where no
  // end of the element stands free (a wall of a section runs out of the crop above and stops at a window below) it is laid across it.
  const fine = isFineDetail(s.paperUnit);
  const done = new Set<PlanPart>();
  const chains = (st: Stack, sEnd: number, dir: 1 | -1, offset: number, withStructure: boolean): PlannedString[] => {
    const layered = st.edges.length > 2;
    const at = (t: number) => fromFrame(st.f, sEnd, t);
    const base = { along: fromFrame(st.f, 0, 1), outward: fromFrame(st.f, dir, 0), upright: 1 as const };
    const out: PlannedString[] = [];
    if (layered) out.push({ ...base, key: key('layers', st.f, sEnd, dir, st.t0, st.part.id), kind: 'inner', points: st.edges.map(at), offset, measures: st.edges.slice(1).map(() => null) });
    out.push({ ...base, key: key('thickness', st.f, sEnd, dir, st.t0, st.part.id), kind: 'overall', points: [at(st.t0), at(st.t1)], offset: layered ? offset + step : offset, measures: [null] });
    const located = withStructure ? structureOf(st.edges) : null;
    if (located) out.push({ ...base, key: key('structure', st.f, sEnd, dir, st.t0, st.part.id), kind: 'middle', points: located.map(at), offset: offset + 2 * step, measures: located.slice(1).map(() => null) });
    return out;
  };
  const reachOf = (strings: readonly PlannedString[], offset: number) => offset + (strings.length - 1) * step + 3 * h;
  const tries = fine ? [0, step, 2 * step] : [0];
  for (const st of stacks) {
    if (done.has(st.part)) continue;
    const ends: (1 | -1)[] = [-1, 1];
    search: for (const extra of tries) {
      for (const withStructure of fine ? [true, false] : [false]) {
        for (const dir of ends) {
          const sEnd = dir === 1 ? st.s1 : st.s0;
          const [a, b] = [fromFrame(st.f, sEnd, st.t0), fromFrame(st.f, sEnd, st.t1)];
          const strings = chains(st, sEnd, dir, first + extra, withStructure);
          const region = regionOf(st.f, sEnd, dir, reachOf(strings, first + extra), st.t0, st.t1);
          if (!inCrop(boxOf([a, b])) || !free(region, new Set([st.part]))) continue;
          out.strings.push(...strings);
          placed.push(region);
          done.add(st.part);
          break search;
        }
      }
    }
  }
  if (fine) {
    for (const st of stacks) {
      if (done.has(st.part)) continue;
      // Across the piece where it stands in the crop: the chain's line on the layers' edges, the overall and the structure beyond it, inside the piece.
      const c = extentOf(cropRing(crop), st.f);
      const [lo, hi] = [Math.max(st.s0, c.s0), Math.min(st.s1, c.s1)];
      for (const withStructure of [true, false]) {
        const strings = chains(st, 0, 1, 0, withStructure);
        const reach = (strings.length - 1) * step + 2 * h;
        const sLine = (lo + hi) / 2 - reach / 2;
        const region = boxOf([fromFrame(st.f, sLine - h, st.t0), fromFrame(st.f, sLine + reach, st.t1)]);
        if (sLine - h < lo || sLine + reach > hi || !free(region, new Set([st.part]))) continue;
        out.strings.push(...chains(st, sLine, 1, 0, withStructure).map((x) => ({ ...x, key: x.key.replace(':', ':across,') })));
        placed.push(region);
        done.add(st.part);
        break;
      }
    }
  }
  out.dropped = new Set(stacks.map((st) => st.part)).size - done.size;

  // 2. The reveal of each door or window: from the face of the wall to the frame and on to the other face, at an end of the wall it stands in.
  for (const op of openings) {
    if (detail.kind === 'elevation') break;
    const revealed = revealOf(op, stacks);
    for (const r of revealed) {
      const region = regionOf(r.stack.f, r.sEnd, r.dir, first + 3 * h, r.stack.t0, r.stack.t1);
      if (!free(region, new Set([op, r.stack.part]))) continue;
      const at = (t: number) => fromFrame(r.stack.f, r.sEnd, t);
      // One chain across the wall at the opening's edge: reveal, frame, reveal, adding up to the wall's thickness, the same distance from the wall's end as a layer chain.
      out.strings.push({ key: key('reveal', r.stack.f, r.sEnd, r.dir, r.stack.t0, op.id), kind: 'inner', upright: -1, along: fromFrame(r.stack.f, 0, 1), outward: fromFrame(r.stack.f, r.dir, 0), points: r.edges.map(at), offset: first, measures: r.edges.slice(1).map(() => null) });
      placed.push(region);
      break;
    }
  }

  // 3. On a section or an elevation, the sill and the head of each opening from the finished floor.
  if (detail.kind !== 'plan') for (const op of openings) heightsOf(op, stacks, detail, first, h, free, step, regionAt, (str, region) => { out.strings.push(str); placed.push(region); });
  return { strings: out.strings, ...(detail.frame ? { frame: detail.frame } : {}), skippedFacades: 0, droppedStrings: out.dropped, droppedOpenings: 0, angle: 0, outline: [] };
}

interface Reveal { stack: Stack; sEnd: number; dir: 1 | -1; edges: number[] }

/** Where the opening `op` meets the end of a wall piece, with the faces its frame stands at across the wall. */
function revealOf(op: PlanPart, stacks: readonly Stack[]): Reveal[] {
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
      // The wall's faces and the frame's, ascending: a frame flush with a face leaves that reveal out.
      const edges = distinct([st.t0, ot0, ot1, st.t1]);
      if (edges.length < 3) continue;
      out.push({ stack: st, sEnd, dir, edges });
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
    const string = (kind: 'inner' | 'overall', name: string, values: number[], offset: number): PlannedString => ({ key: `${name}:${sx},${sy}@${op.id}`, kind, upright: 1, along: { x: 0, y: 1 }, outward: { x: dir, y: 0 }, points: values.map((y): Pt => ({ x, y })), offset, measures: values.slice(1).map(() => null) });
    add(string('inner', 'heights', ys, first), region);
    if (head.length) add(string('overall', 'head', head, first + step), region);
    return;
  }
}
