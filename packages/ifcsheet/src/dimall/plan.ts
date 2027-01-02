/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL's planner: from the cut outlines of a plan's walls, doors and
 * windows, the dimension strings an architect draws around the building.
 *
 * Each outer facade that has openings or cross walls gets, outward from the
 * building: an inner string (the corner walls, the cross walls and the door
 * and window edges), a middle string (corner to cross-wall axes to corner,
 * only when cross walls meet the facade) and an overall string. The first
 * string stands 20 mm (paper) from the facade by default (a dimension style
 * setting), the next ones 8 mm further. The strings of two facades on one side
 * that run beside each other stand 8 mm apart too (`lanes.ts`).
 * Pure and deterministic: the same parts give the same strings.
 */

import type { Pt } from '../draft-types.js';
import { breakEdges, contentOf, facadeEnds, facadesOf, inFacade, type Facade, type FacadeContent } from './facades.js';
import { COATED, splitCoats } from './coats.js';
import { shortCuts, sidesBetween, wholeFacade } from './cut-short.js';
import { closingBoxes, closingTolerance, filledGaps } from './close.js';
import { freeLine, repeats, type Lane } from './lanes.js';
import { linesAhead, pastLines } from './past-lines.js';
import { wallGaps } from './layers.js';
import { boxOf, outlinesOf, pointInRing, ringOfBox, rotate, type Box } from './outline.js';
import { readPlan } from './read.js';
import type { DimensionPlan, DimensionSettings, PlannedString, PlanPart, StringKind } from './types.js';

/** Paper mm from the facade to the first string when the dimension style has no setting (the style default, `DEFAULT_DIM_STYLE.allOffset`): clear of a row of tags. */
export const FIRST_MM = 20;
export const STEP_MM = 8;
/** Points closer than this along a string are one point (metres). */
const SAME = 0.005;
/** How far short of its ends (metres) a string is tested for running through the building. */
const CORNER = 0.01;
/** A separate mass shorter than this (metres) is a post, not a wall to dimension. */
const MIN_MASS = 2;
/** A mass thicker than this (metres) is more than one wall. */
const BARE_WALL = 1;
/** How far (metres) into a wall a string's end may lie, at an inner corner where the facade ends at a wall's core and its finish coat stands proud of it (a sample model's site wall, 12 mm). */
const ON_WALL = 0.05;
/** How much further out (paper mm) a string may stand to clear a wall in its way, a site wall in front of the building: beyond that it is left out. */
const MAX_PUSH_MM = 30;

/** The values ascending, those within SAME of the one before merged into it; the last value stays the end of the string. */
function distinct(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) if (out.length === 0 || v - out[out.length - 1] > SAME) out.push(v);
  if (out.length > 1) out[out.length - 1] = sorted[sorted.length - 1];
  return out;
}

const key = (f: Facade, kind: StringKind) => `${kind}:${Math.round(f.n.x)},${Math.round(f.n.y)}@${(f.D).toFixed(2)}`;

export function planDimensions(parts: readonly PlanPart[], settings: DimensionSettings): DimensionPlan {
  const empty: DimensionPlan = { strings: [], skippedFacades: 0, droppedStrings: 0, droppedOpenings: 0, angle: 0, outline: [] };
  const { angle, walls, wholeWalls, wallBoxes, offAxis, bridged, fillers } = readPlan(parts);
  const inexact = bridged.filter((o) => !o.exact);
  // What a facade's strings measure are the walls: a coat of plaster on one shapes the outline and has no figure.
  const { bare, coats } = splitCoats(wallBoxes);
  const leftOut = new Set<number>();
  // A plan that cuts only bare walls: two gable walls under a roof, with nothing cut between them. Each wall gets its own facades, and a face turned towards another wall is an inner face, not a facade. A plan with an enclosed mass is that mass; what stands apart from it (a boundary wall) is not the building.
  // A door or window in its gap is the wall to the outline: a door against a corner leaves the corner's gap at its frame. A wider gap that something else the plan cuts stands in and fills is closed as the walls' own, and a facade can end on it.
  const shut = [...wallBoxes, ...bridged.map((o) => o.box)], tol = closingTolerance(wallBoxes);
  const filled = filledGaps(shut, fillers, tol);
  const masses = outlinesOf([...walls, ...wholeWalls.flatMap(wallGaps).map(ringOfBox), ...closingBoxes(shut, tol).map(ringOfBox), ...filled.map(ringOfBox), ...bridged.map((o) => ringOfBox(o.box))]);
  if (masses.length === 0) return empty;
  const loop = masses[0];
  const loops = isBareWall(loop) ? masses.filter((m) => isBareWall(m)) : [loop];
  const back = (p: Pt) => rotate(p, angle);
  const first = (settings.firstMm ?? FIRST_MM) * settings.paperUnit, step = (settings.stepMm ?? STEP_MM) * settings.paperUnit;
  // What the view carries, in the frame of the walls: a string never stands over a tag or a note.
  const clear = (settings.clear ?? []).map((r) => boxOf([{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }].map((p) => rotate(p, -angle))));
  const seen = (settings.lines ?? []).map((l) => ({ a: rotate(l.a, -angle), b: rotate(l.b, -angle) }));
  const cuts = shortCuts(parts, angle);
  const facades: { f: Facade; c: FacadeContent | null; base: number; strings: PlannedString[]; blocked: boolean }[] = [];
  let skipped = 0, dropped = 0;
  for (const run of loops.flatMap((m) => facadesOf(m).map((f) => ({ ...f, mass: m })))) {
    if (loops.length > 1 && facesAnotherMass(run, run.mass, loops)) {
      skipped++;
      continue;
    }
    const ends = facadeEnds(run, filled.length ? [...wallBoxes, ...filled] : wallBoxes);
    if (!ends) {
      // A run with no wall's outer face on it: round a wall at an angle it is a facade the plan cannot measure, and is reported. Otherwise it is the far side of a wall seen through a gap in the outline, not a facade at all.
      if (offAxis.some((ring) => ring.some((p) => touchesRun(run, p)))) dropped++;
      else skipped++;
      continue;
    }
    const f = wholeFacade({ ...run, ...ends }, cuts);
    const c = contentOf(f, bare, bridged, coats);
    for (const o of inexact) if (Math.abs(inFacade(f, o.box).d1 - f.D) <= 0.03 && contentOf(f, bare, [{ ...o, exact: true }], coats).openings.length > 0) leftOut.add(o.part.id);
    if (c.openings.length === 0 && c.crossFaces.length === 0) {
      skipped++;
      continue;
    }
    // Only what stands within the push a string may take is cleared: a tag across a courtyard, or on another wing, is not in front of this facade, and strings stood beyond it would run far out over the sheet.
    const reach = first + MAX_PUSH_MM * settings.paperUnit, pad = settings.textHeight * 1.5;
    const ahead = clearanceOf(f, clear, reach);
    let base = Math.max(first, ahead > 0 ? ahead + pad : 0);
    // Pushed out of reach: the strings stand at the facade if the space for them is free (a courtyard), else the facade is left out and its strings counted.
    let blocked = false;
    if (base > reach) {
      base = first;
      blocked = clearanceOf(f, clear, first + 2 * step + pad) > 0;
    }
    facades.push({ f, c, base, strings: [], blocked });
  }
  // The sides between two walls cut short under a roof: nothing of them is cut, and only their whole length is known.
  for (const f of sidesBetween(cuts)) if (!facades.some((o) => o.f.n.x === f.n.x && o.f.n.y === f.n.y && o.f.D >= f.D - SAME)) facades.push({ f, c: null, base: first, strings: [], blocked: false });
  // The facades of a side are placed from the one whose strings start furthest in, so a recess has its strings inside those of the front it opens in. One whose strings are sent far out, over tags away from its face, comes after those that stand where they belong.
  const maxPush = MAX_PUSH_MM * settings.paperUnit;
  const sentOut = (o: { base: number }) => (o.base > first + maxPush ? 1 : 0);
  const sides = new Map<string, Lane[]>();
  for (const { f, c, base, strings, blocked } of [...facades].sort((x, y) => sentOut(x) - sentOut(y) || x.f.D + x.base - y.f.D - y.base)) {
    const side = `${f.n.x},${f.n.y}`;
    const taken = sides.get(side) ?? [];
    sides.set(side, taken);
    const at = (s: number): Pt => back({ x: f.u.x * s + f.n.x * f.D, y: f.u.y * s + f.n.y * f.D });
    // Recesses on one line behind a front that stands out between them: each is measured to its own corners. From the first recess to the last there is nothing to measure, and the front carries the axes and the whole length.
    const recesses = !!f.breaks && facades.some((o) => o.f.n.x === f.n.x && o.f.n.y === f.n.y && o.f.D > f.D + SAME && o.f.s0 <= f.s0 && o.f.s1 >= f.s1);
    const corners = recesses ? breakEdges(f, wallBoxes) : [];
    // The bare face of a wall behind the coat a recess ends at is not a second corner.
    const faces = (c?.crossFaces ?? []).filter((s) => !corners.some((e) => Math.abs(e - s) <= COATED));
    const sets: [StringKind, number[]][] = c ? [['inner', [f.s0, f.s1, ...c.endFaces, ...faces, ...c.openings, ...corners]]] : [];
    if (c?.crossAxes.length && !recesses) sets.push(['middle', [f.s0, f.s1, ...c.crossAxes]]);
    if (!recesses) sets.push(['overall', [f.s0, f.s1]]);
    let inside = -Infinity;
    const ahead = linesAhead(seen, f, first + maxPush);
    sets.forEach(([kind, values], i) => {
      const along = distinct(values);
      if (along.length < 2) return;
      if (blocked) {
        dropped++;
        return;
      }
      // A string stands outside the building: on a facade of a notch or a courtyard its line would run through the building, over its rooms and labels, so it is left out and counted.
      const through = (o: number, ways?: readonly number[]) => loops.some((m) => runsThrough(m, f, along[0], along[along.length - 1], o, ways));
      const planned = Math.max(base + step * i, inside + step);
      // A wall apart from the building that the line would cross (a site wall round the plot): the string stands beyond it, and the ones after it further out. Too far beyond, it is left out and counted.
      const pastWalls = (o: number) => clearOfWalls(walls, f, along[0], along[along.length - 1], o, step, base + step * i + maxPush + o - planned);
      // Then past a balcony, a canopy or steps in front of the facade, where it can stand there.
      const clearFrom = (o: number): number | null => {
        const clearAt = pastWalls(o);
        const past = clearAt === null ? null : pastLines(ahead, along[0], along[along.length - 1], clearAt, settings.textHeight * 1.5, first + maxPush + step * i);
        return past !== null && past !== clearAt && !through(past) && pastWalls(past) === past ? past : clearAt;
      };
      const alone = through(planned) ? null : clearFrom(planned);
      let offset = alone !== null && through(alone) ? null : alone;
      // Out past the strings of the side's other facades that it runs beside, and past any wall in the way there. The way to the line is tested where the string stands alone: further out only the line is.
      for (let round = 0; offset !== null && round < 8; round++) {
        const line = freeLine(taken, along, f.D + offset, step);
        if (line === f.D + offset) break;
        offset = clearFrom(line - f.D);
      }
      // A span between the two edges of a door or window measures that element.
      const measures = along.slice(1).map((s1, k) => (kind === 'inner' ? c?.openingParts.find((o) => Math.abs(o.s0 - along[k]) <= SAME && Math.abs(o.s1 - s1) <= SAME)?.id ?? null : null));
      // A repeat of a string beside it says nothing more; one that measures a door or window is that element's own.
      if (alone !== null && offset !== null && measures.every((id) => id === null) && repeats(taken, along, f.D + alone, f.D + offset, step)) return;
      if (offset === null || through(offset, [1])) {
        dropped++;
        return;
      }
      inside = offset;
      taken.push({ points: along, line: f.D + offset });
      strings.push({ key: key(f, kind), kind, along: back(f.u), outward: back(f.n), points: along.map(at), offset, measures });
    });
  }
  const strings = facades.flatMap((o) => o.strings);
  return { strings, skippedFacades: skipped, droppedStrings: dropped, droppedOpenings: leftOut.size, angle, outline: loop.map(back) };
}

/** Whether a mass is one wall on its own, of some length: no thicker than a wall, and not a post. */
function isBareWall(mass: readonly Pt[]): boolean {
  const b = boxOf(mass);
  return Math.min(b.x1 - b.x0, b.y1 - b.y0) <= BARE_WALL && Math.max(b.x1 - b.x0, b.y1 - b.y0) >= MIN_MASS;
}

/** Whether another mass stands straight in front of the facade, looking out from the middle of its run. */
function facesAnotherMass(f: Facade, own: readonly Pt[], masses: readonly (readonly Pt[])[]): boolean {
  const s = (f.s0 + f.s1) / 2;
  return masses.some((m) => {
    if (m === own) return false;
    const r = inFacade(f, boxOf(m));
    return r.d0 >= f.D && r.s0 <= s && r.s1 >= s;
  });
}

/** Whether a point lies on the facade's line, within its run. */
function touchesRun(f: Facade, p: Pt): boolean {
  const s = p.x * f.u.x + p.y * f.u.y, d = p.x * f.n.x + p.y * f.n.y;
  return Math.abs(d - f.D) <= 0.05 && s >= f.s0 - 0.05 && s <= f.s1 + 0.05;
}

/** How far beyond the facade's outer face the boxes in front of it reach (zero when none): a box in front is one that overlaps the facade's run, reaches outside its face and starts within `reach` of it. */
function clearanceOf(f: Facade, boxes: readonly Box[], reach: number): number {
  let far = 0;
  for (const b of boxes) {
    const r = inFacade(f, b);
    if (r.s1 > f.s0 && r.s0 < f.s1 && r.d1 > f.D + SAME && r.d0 <= f.D + reach) far = Math.max(far, r.d1 - f.D);
  }
  return far;
}

/** Whether the string's line, or the way to it from the facade, passes through the building `loop` (the facade frame `f`, from `s0` to `s1`, `offset` out; `ways`: how much of the way each line tested is). */
function runsThrough(loop: readonly Pt[], f: Facade, s0: number, s1: number, offset: number, ways: readonly number[] = [0.5, 1]): boolean {
  // Its ends stay clear of the walls it ends at: at an inner corner the end of the line lies on the wall of the other wing, which is neither inside nor through it.
  const [a, b] = [s0 + CORNER, s1 - CORNER];
  const steps = Math.max(1, Math.ceil((b - a) / 0.25));
  for (let k = 0; k <= steps; k++) {
    const s = a + ((b - a) * k) / steps;
    for (const d of ways) {
      const out = f.D + offset * d;
      if (pointInRing({ x: f.u.x * s + f.n.x * out, y: f.u.y * s + f.n.y * out }, loop)) return true;
    }
  }
  return false;
}

/**
 * Where a string from `s0` to `s1` of the facade `f` stands clear of the `rings` (in the facade's frame), from `offset` outward:
 * past each wall its line would cross, `gap` beyond its far face. Its ends may lie on a wall, at an inner corner. Null when that
 * is further out than `limit`.
 */
function clearOfWalls(rings: readonly (readonly Pt[])[], f: Facade, s0: number, s1: number, offset: number, gap: number, limit: number): number | null {
  let at = offset;
  for (let round = 0; round < 8 && at <= limit; round++) {
    const far = farInWay(rings, f, s0 + ON_WALL, s1 - ON_WALL, f.D + at);
    if (far === null) return at;
    at = far - f.D + gap;
  }
  return null;
}

/** How far out (`d`) the rings that the line at `d` from `s0` to `s1` crosses reach between `s0` and `s1`; null when it crosses none. */
function farInWay(rings: readonly (readonly Pt[])[], f: Facade, s0: number, s1: number, d: number): number | null {
  let far: number | null = null;
  for (const ring of rings) {
    const sd = ring.map((p) => ({ s: p.x * f.u.x + p.y * f.u.y, d: p.x * f.n.x + p.y * f.n.y }));
    // Where the ring's edges cross the line, ordered: inside the ring between each pair.
    const cuts: number[] = [];
    let reach = -Infinity;
    for (let i = 0; i < sd.length; i++) {
      const a = sd[i], b = sd[(i + 1) % sd.length];
      if (a.d > d !== b.d > d) cuts.push(a.s + ((b.s - a.s) * (d - a.d)) / (b.d - a.d));
      if (a.s >= s0 && a.s <= s1) reach = Math.max(reach, a.d);
      // Where the edge passes the string's ends: the ring's reach inside them.
      for (const e of [s0, s1]) if (a.s < e !== b.s < e) reach = Math.max(reach, a.d + ((b.d - a.d) * (e - a.s)) / (b.s - a.s));
    }
    cuts.sort((x, y) => x - y);
    let crosses = false;
    for (let k = 0; k + 1 < cuts.length; k += 2) if (cuts[k] < s1 && cuts[k + 1] > s0) crosses = true;
    if (crosses) far = Math.max(far ?? -Infinity, reach);
  }
  return far;
}

/** The line a string runs on: from its first to its last point, moved out by its offset. */
export function stringLine(s: PlannedString): { a: Pt; b: Pt } {
  const move = (p: Pt): Pt => ({ x: p.x + s.outward.x * s.offset, y: p.y + s.outward.y * s.offset });
  return { a: move(s.points[0]), b: move(s.points[s.points.length - 1]) };
}
