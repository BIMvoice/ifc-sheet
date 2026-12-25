/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL inside the rooms (#638): each room of the plan gets its clear width and its clear depth, one dimension per
 * direction, between the faces of the walls that bound it.
 *
 * The rooms come from the model's spaces and say only WHICH walls bound a room and where it is; the figure is read
 * off the walls, with the same readings as the outer chains (`read.ts`): the distance between the two wall faces that
 * face each other along a line through the room. A line counts only when both faces are where the room's outline says
 * its sides are (so a column or a partition in the way is not a side), the whole run lies inside the room's outline
 * (so a line that slipped through a door into the next room is not), and no wall off the plan's axes is near the room.
 * A non-rectangular room is measured along a line where its two extreme sides are both walls of the plan: the figure
 * is then the true clear distance between two parallel walls, and its overall size.
 *
 * The line is then placed where the dimension (line, ticks and figure) touches nothing: no wall, no tag or room label,
 * no symbol, no other dimension. Lines are tried from the walls inwards. A chain with no such place is left out and
 * counted; nothing is printed over anything.
 */

import type { AnnotationShape, Pt } from '../draft-types.js';
import { figureUp } from '../figure-layout.js';
import { BoxGrid } from './box-grid.js';
import { figureWidth, type DimAllMeasure } from './measure.js';
import { boxOf, pointInRing, rotate, type Box } from './outline.js';
import { readPlan } from './read.js';
import { segmentHitsRect } from './tag-clear.js';
import type { PlanPart } from './types.js';

export interface RoomInput {
  /** Names the room, so a rerun finds its dimensions again (its GlobalId). */
  id: string;
  /** The room's outline on the plan, drawing space. */
  ring: Pt[];
}

export interface RoomChain {
  /** Names the room and the direction, without where the line stands. */
  key: string;
  room: string;
  dir: 'x' | 'y';
  /** The two wall faces, drawing space, on the line the dimension stands on. */
  a: Pt;
  b: Pt;
  /** The clear distance between them, metres. */
  length: number;
  /** The wall faces' positions along the direction, in the plan's frame: what a rerun's stamp is made of. */
  from: number;
  to: number;
}

export interface RoomPlan {
  chains: RoomChain[];
  /** Chains left out: no true figure, or no place clear of everything. */
  dropped: number;
  /** Of `dropped`, the chains whose places were not all tried: the room offered more than `MAX_TRIES` (#829). */
  outOfTries: number;
  /** The model has no spaces on this plan. */
  noRooms: boolean;
  /** The dimension shape of each chain, in the order of `chains`, with its figure placed. */
  shapes: Extract<AnnotationShape, { type: 'dimension' }>[];
}

export interface RoomSettings {
  textHeight: number;
  /** How a figure is measured and which way is up on screen. */
  measure: DimAllMeasure;
  /** What the view already carries (tags, room labels, symbols, dimensions), drawing space. A figure keeps clear of all of it; a dimension line may run across what is `crossable` (a section's cut line, a dashed roof or grid line). */
  obstacles: readonly (Box & { crossable?: boolean })[];
  /** Every line the drawing carries (hidden ones too), drawing space: a figure keeps clear of all of them, and a dimension line never runs along one. */
  lines?: readonly { a: Pt; b: Pt }[];
  /** The lines that run across the rooms (dashed ones, the sections' cut lines): a figure keeps clear of them where the room has such a place, else it stands as if they were not there; a dimension line never runs along one. */
  acrossLines?: readonly { a: Pt; b: Pt }[];
  /** The width a figure of so many metres prints at a text height, in the style's unit and face; absent: as `measure` has it. */
  figureWidth?: (metres: number, height: number) => number;
  /** The dimension style writes the figure above its line, so only that side of the line is kept free for it; absent: both sides. */
  figureAbove?: boolean;
}

/** A side of the room's outline and the wall face found for it may differ by this (metres): spaces are drawn to the finish or to the axis. */
const SIDE_TOL = 0.25;
/** The room's outline is sampled this far inside the faces (metres): a space a skirting smaller than the walls is still the room. */
const INSET = 0.15;
const STEP = 0.05;
/** A figure slides along its line in steps of this (metres). */
const SLIDE = 0.1;
/** The most places a room's figure is tried at in one direction (lines through the room times steps along them); past it the chain is left out and counted (#829). A large hall tried at every 5 cm line and every 10 cm step would otherwise run into the hundreds of thousands. */
export const MAX_TRIES = 20_000;
/** A room smaller than this either way (metres) has no room for a figure. */
const MIN_SIDE = 0.8;
/** A wall at an angle within this of a room (metres) means its sides are not walls on the axes. */
const NEAR_OFF_AXIS = 0.3;
/** A wall face shorter than this along the room (metres) is a post or a jamb, not a wall that bounds it. */
const MIN_FACE = 0.4;
/** How far from its line a figure reaches, in text heights (glyphs 0.3 to 1.02 above the line; a placement style other than above may put them on either side). */
const FIGURE_BAND = 1.05;
/** How far a line stands from the walls beside it where the room has such a place (metres): nearer, it reads as one more line of the wall. */
const OFF_WALL = 0.35;

const T = (p: Pt): Pt => ({ x: p.y, y: p.x });
const tBox = (b: Box): Box => ({ x0: b.y0, y0: b.x0, x1: b.y1, y1: b.x1 });
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** Whether two boxes meet, edges touching included: a segment that hits a rectangle, or runs along a line, has a box that meets the rectangle's. */
const meets = (a: Box, b: Box) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
const segBox = (l: { a: Pt; b: Pt }): Box => ({ x0: Math.min(l.a.x, l.b.x), y0: Math.min(l.a.y, l.b.y), x1: Math.max(l.a.x, l.b.x), y1: Math.max(l.a.y, l.b.y) });
const grown = (b: Box, m: number): Box => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
const union = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

/** The free stretches of the line `y` between the solids, each as [from, to]. */
function freeRuns(solids: readonly Box[], y: number, within: readonly [number, number]): [number, number][] {
  const hit = solids.filter((s) => s.y0 < y - 0.002 && s.y1 > y + 0.002).sort((a, b) => a.x0 - b.x0);
  const runs: [number, number][] = [];
  let at = -Infinity;
  for (const s of hit) {
    if (s.x0 > at && Number.isFinite(at)) runs.push([at, s.x0]);
    at = Math.max(at, s.x1);
  }
  return runs.filter(([a, b]) => b > within[0] - SIDE_TOL && a < within[1] + SIDE_TOL);
}

interface Line { cross: number; lo: number; hi: number }

/** The lines through a room, in the frame where the chain runs along x: where both faces are the room's sides, nearest the walls first. */
function linesOf(ring: readonly Pt[], solids: readonly Box[]): Line[] {
  const b = boxOf(ring);
  const out: Line[] = [];
  for (let y = b.y0 + INSET; y <= b.y1 - INSET + 1e-3; y += STEP) {
    for (const [lo, hi] of freeRuns(solids, y, [b.x0, b.x1])) {
      if (Math.abs(lo - b.x0) > SIDE_TOL || Math.abs(hi - b.x1) > SIDE_TOL) continue;
      // Both faces are walls with some length along the room, not a jamb or a post.
      const long = (s: Box) => s.y0 < y && s.y1 > y && s.y1 - s.y0 >= MIN_FACE;
      if (!solids.some((s) => s.x1 === lo && long(s)) || !solids.some((s) => s.x0 === hi && long(s))) continue;
      let inside = true;
      for (let x = lo + INSET; x <= hi - INSET && inside; x += 0.1) inside = pointInRing({ x, y }, ring);
      if (inside) out.push({ cross: y, lo, hi });
    }
  }
  // Nearest the walls first, those too near one to be read apart from it last.
  const order = (l: Line): number => { const d = Math.min(l.cross - b.y0, b.y1 - l.cross) - OFF_WALL; return d >= -1e-9 ? d : 1e3 - d; };
  return out.sort((p, q) => order(p) - order(q));
}

/** How close (metres) a drawing line must lie to a dimension line, and how little of it must overlap, for the dimension to be drawn along it. */
const ALONG_TOL = 0.04;
const ALONG_MIN = 0.05;

/** Whether the dimension line from `a` to `b` runs along `l`: parallel to it, within `ALONG_TOL`, over more than `ALONG_MIN` of its length. Only a line whose box meets the dimension line's, grown by `ALONG_TOL`, can. */
function runsAlong(a: Pt, b: Pt, l: { a: Pt; b: Pt }): boolean {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const [da, db] = [l.a, l.b].map((p) => (p.x - a.x) * -u.y + (p.y - a.y) * u.x);
  if (Math.abs(da) > ALONG_TOL || Math.abs(db) > ALONG_TOL) return false;
  const [sa, sb] = [l.a, l.b].map((p) => (p.x - a.x) * u.x + (p.y - a.y) * u.y);
  return Math.min(len, Math.max(sa, sb)) - Math.max(0, Math.min(sa, sb)) > ALONG_MIN;
}

/** Whether a dimension line may run over `t`: it is a thing that crosses the line (longer across it than along it), not one that runs with it, which would draw the line on top of another. */
function crosses(t: Box & { crossable?: boolean }, flip: boolean): boolean {
  if (!t.crossable) return false;
  const [w, d] = [t.x1 - t.x0, t.y1 - t.y0];
  return (flip ? w : d) > (flip ? d : w);
}

type DimShape = Extract<AnnotationShape, { type: 'dimension' }>;

/** The dimension of a line (in the frame where the chain runs along x, or along y when `flip`), its figure `du` along it from the middle. */
function chainShape(l: Line, flip: boolean, back: (p: Pt) => Pt, height: number, du: number): DimShape {
  const at = (u: number): Pt => back(flip ? { x: l.cross, y: u } : { x: u, y: l.cross });
  const mid = (l.lo + l.hi) / 2;
  return { type: 'dimension', variant: 'aligned', a: at(l.lo), b: at(l.hi), at: at(mid), height, ...(du === 0 ? {} : { textAt: at(mid + du) }) };
}

export function planRoomChains(parts: readonly PlanPart[], rooms: readonly RoomInput[], settings: RoomSettings, read: ReturnType<typeof readPlan> = readPlan(parts)): RoomPlan {
  const out: RoomPlan = { chains: [], dropped: 0, outOfTries: 0, noRooms: rooms.length === 0, shapes: [] };
  if (rooms.length === 0) return out;
  const { angle, wallBoxes, bridged, offAxis } = read;
  const solids = [...wallBoxes, ...bridged.filter((o) => o.exact !== false).map((o) => o.box)];
  const solidsT = solids.map(tBox);
  const h = settings.textHeight, pad = 0.3 * h;
  const back = (p: Pt) => rotate(p, angle);
  // Everything already on the view, in the frame of the walls; what this run places joins it.
  const taken: (Box & { crossable?: boolean })[] = settings.obstacles.map((r) => ({ ...boxOf([{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }].map((p) => rotate(p, -angle))), ...(r.crossable ? { crossable: true } : {}) }));
  // Every place a figure is tried is tested against what stands there, not against the whole drawing (#829): the lines and what is taken are kept in grids by where they are.
  const cell = Math.max(0.25, 2 * h);
  const takenGrid = new BoxGrid<Box & { crossable?: boolean }>(cell);
  const take = (t: Box & { crossable?: boolean }) => takenGrid.add(t, t);
  taken.forEach(take);
  const gridOf = (lines: RoomSettings['lines'] = []) => {
    const grid = new BoxGrid<{ a: Pt; b: Pt; box: Box }>(cell);
    for (const l of lines) {
      const r = { a: rotate(l.a, -angle), b: rotate(l.b, -angle) };
      const box = segBox(r);
      grid.add(box, { ...r, box });
    }
    return grid;
  };
  const drawn = gridOf(settings.lines), across = gridOf(settings.acrossLines);
  for (const room of [...rooms].sort((a, b) => a.id.localeCompare(b.id))) {
    const ring = room.ring.map((p) => rotate(p, -angle));
    const box = boxOf(ring);
    const turned = offAxis.some((r) => r.some((p) => p.x > box.x0 - NEAR_OFF_AXIS && p.x < box.x1 + NEAR_OFF_AXIS && p.y > box.y0 - NEAR_OFF_AXIS && p.y < box.y1 + NEAR_OFF_AXIS));
    if (ring.length < 3 || box.x1 - box.x0 < MIN_SIDE || box.y1 - box.y0 < MIN_SIDE || turned) {
      out.dropped += 2;
      continue;
    }
    // The drawing's lines in and round this room.
    const isNear = (l: { box: Box }) => l.box.x1 > box.x0 - 0.3 && l.box.x0 < box.x1 + 0.3 && l.box.y1 > box.y0 - 0.3 && l.box.y0 < box.y1 + 0.3;
    for (const dir of ['x', 'y'] as const) {
      const flip = dir === 'y';
      const lines = flip ? linesOf(ring.map(T), solidsT) : linesOf(ring, solids);
      let placed = false;
      const frameBox = flip ? tBox : (b: Box) => b;
      // The side of its line the figure reads on (+1 toward the larger cross position), or 0 when it may be either.
      const up = settings.figureAbove ? rotate(figureUp(back(flip ? { x: 0, y: 1 } : { x: 1, y: 0 }), settings.measure.frame.up, settings.measure.frame.right), -angle) : null;
      const side = up ? Math.sign(flip ? up.x : up.y) : 0;
      // A figure stands at the middle of its line; where something stands there (a section's cut line through the room, say), it slides along its line, the nearest free place first, with the leader a moved figure carries.
      const widths = new Map<number, number>();
      const widthOf = (l: Line) => {
        const k = Math.round((l.hi - l.lo) * 1000);
        if (!widths.has(k)) widths.set(k, settings.figureWidth?.(l.hi - l.lo, h) ?? figureWidth(settings.measure, chainShape(l, flip, back, h, 0), h));
        return widths.get(k) as number;
      };
      const reach = Math.max(0, ...lines.map((l) => (l.hi - l.lo) / 2 - widthOf(l) / 2 - h));
      // Whether a line of the drawing runs along the dimension line: the same wherever its figure slides, so asked once a line.
      const along = new Map<Line, boolean>();
      const alongOf = (l: Line, pa: Pt, pb: Pt): boolean => {
        let v = along.get(l);
        if (v === undefined) along.set(l, (v = [drawn, across].some((g) => g.some(grown(segBox({ a: pa, b: pb }), ALONG_TOL), (ln) => isNear(ln) && runsAlong(pa, pb, ln)))));
        return v;
      };
      let tries = 0, outOfTries = false;
      const tryPlace = (l: Line, du: number, grids: readonly (typeof drawn)[]): boolean => {
        tries++;
        const width = widthOf(l);
        // The figure must sit between the faces, with a text height to spare each side for the ticks.
        if (width + 2 * h > l.hi - l.lo) return false;
        // In the frame where the chain runs along x: the side of its line the figure reads on is kept free, both where the placement style may put it on either; the line itself is thin.
        const mid = (l.lo + l.hi) / 2 + du;
        const figure: Box = { x0: mid - width / 2 - pad, x1: mid + width / 2 + pad, y0: l.cross - (side > 0 ? pad / 2 : FIGURE_BAND * h + pad), y1: l.cross + (side < 0 ? pad / 2 : FIGURE_BAND * h + pad) };
        const line: Box = { x0: l.lo, x1: l.hi, y0: l.cross - 0.15 * h, y1: l.cross + 0.15 * h };
        // The line ends on the faces it measures: only the figure is tested against the walls.
        const [figureAt, lineAt] = [frameBox(figure), frameBox(line)];
        const [pa, pb] = [l.lo, l.hi].map((u) => (flip ? { x: l.cross, y: u } : { x: u, y: l.cross }));
        if (grids.some((g) => g.some(figureAt, (ln) => meets(ln.box, figureAt) && isNear(ln) && segmentHitsRect(ln, figureAt, 0))) || alongOf(l, pa, pb)) return false;
        const both = union(figureAt, lineAt);
        if (solids.some((s) => overlaps(figureAt, s)) || takenGrid.some(both, (t) => meets(t, both) && (overlaps(figureAt, t) || (overlaps(lineAt, t) && !crosses(t, flip))))) return false;
        // A line may cross the other line of its room (the two cross, or meet at a corner); no line runs through a figure.
        take({ ...lineAt, crossable: true });
        take(figureAt);
        const [a, b] = [l.lo, l.hi].map((u) => back(flip ? { x: l.cross, y: u } : { x: u, y: l.cross }));
        out.chains.push({ key: `room:${room.id}:${dir}`, room: room.id, dir, a, b, length: l.hi - l.lo, from: l.lo, to: l.hi });
        out.shapes.push(chainShape(l, flip, back, h, du));
        return true;
      };
      // Clear of the lines across the room too; with no such place, as if they were not there.
      for (const grids of settings.acrossLines?.length ? [[drawn, across], [drawn]] : [[drawn]]) {
        tries = 0;
        for (let k = 0; k <= Math.floor(reach / SLIDE + 1e-9) && !placed && tries < MAX_TRIES; k++) {
          for (const sign of k === 0 ? [1] : [1, -1]) {
            placed = lines.some((l) => tries < MAX_TRIES && tryPlace(l, sign * k * SLIDE, grids));
            if (placed || tries >= MAX_TRIES) break;
          }
        }
        if (placed) break;
        outOfTries = tries >= MAX_TRIES;
      }
      if (!placed) {
        out.dropped++;
        if (outOfTries) out.outOfTries++;
      }
    }
  }
  return out;
}
