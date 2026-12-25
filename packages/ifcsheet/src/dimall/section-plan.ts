/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL on a whole section: the heights a reader looks for, on one side of the building. Next to the facade the sills and heads of the
 * doors and windows its wall is cut at; beyond it each clear height and slab thickness up to the top of the parapet (or, under a
 * pitched roof, of the roof), or each storey's height in a model without slabs; outermost the whole height. The clear heights and slabs are measured along one vertical line through the
 * rooms nearest that side, so every figure is a distance of the model. Pure and deterministic; the strings are drawn as a plan's are.
 */

import type { Pt } from '../draft-types.js';
import { distinct, TOUCH } from './detail-geom.js';
import type { DetailInputs } from './detail-plan.js';
import { boxOf, type Box } from './outline.js';
import { STEP_MM } from './plan.js';
import type { DimensionPlan, PlannedString, PlanPart, StringKind } from './types.js';

/** Paper millimetres from the building to the first string of a section. */
export const SECTION_FIRST_MM = 12;

export interface SectionSettings {
  paperUnit: number;
  textHeight: number;
  firstMm?: number;
  /** Boxes of what the view carries already (tags, notes, level marks), drawing space. */
  clear?: readonly Box[];
  /** Where the view's level marks stand: the strings take the other side. */
  marks?: readonly Pt[];
}

/** A band of slab the line passes through, in heights. */
interface Band { bottom: number; top: number }

/** A slab thinner than this (metres) is a covering or a membrane, not a slab a height is measured to. */
const SLAB_MIN = 0.05;
/** No slab is thicker than this (metres): beyond it the outline is a mass. */
const SLAB_MAX = 1;
/** A slab's top is a storey's floor within this (metres): the floor's finish is often not modelled. */
const FLOOR_NEAR = 0.25;
/** Metres between the lines tried. */
const LINE_STEP = 0.25;
/** An outer wall and what is fixed to it stand within this of the building's cut edge (metres). */
const FACADE_ZONE = 0.6;
/** Less height than this under the next slab or level is no storey (metres): a footing's level, a step in the floor. */
const STOREY_MIN = 1.9;
/** The strings stand beyond what the drawing shows beside the outer wall (a balcony, the eaves) up to this far out (metres); a terrace or a site that runs on is no edge of the building. */
const EDGE_MAX = 3;
/** Openings one over the other this close (metres) are one: a figure for the frames between them says nothing. */
const STACKED = 0.15;

/** The band `ring` has at `x`, when its top and its underside are level there; `sloped` when they are not; null when `x` is outside it. */
export function bandAt(ring: readonly Pt[], x: number): Band | 'sloped' | null {
  const ys: number[] = [];
  let sloped = false;
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
    if ((a.x - x) * (b.x - x) >= 0) continue;
    if (Math.abs(b.y - a.y) > 0.01 * Math.abs(b.x - a.x)) sloped = true;
    ys.push(a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
  }
  if (ys.length < 2) return null;
  return sloped ? 'sloped' : { bottom: Math.min(...ys), top: Math.max(...ys) };
}

/** The slabs along the line at `x`, from below, those that touch joined into one; null inside a wall. */
function bandsAt(parts: readonly PlanPart[], x: number): Band[] | null {
  const bands: Band[] = [], finishes: Band[] = [];
  for (const p of parts) {
    if (p.kind === 'door' || p.kind === 'window') continue;
    for (const ring of p.rings) {
      const band = bandAt(ring, x);
      if (!band) continue;
      if (p.kind === 'wall') return null;
      if (band === 'sloped') continue;
      const thick = band.top - band.bottom;
      if (p.kind === 'slab' || p.kind === 'roof') { if (thick >= SLAB_MIN && thick <= SLAB_MAX) bands.push(band); }
      // A floor or ceiling finish on a slab is part of what the clear height is measured to; a column or a wall's cladding is not.
      else { const b = boxOf(ring); if (thick < FLOOR_NEAR && b.x1 - b.x0 > 3 * thick) finishes.push(band); }
    }
  }
  const touches = (a: Band, b: Band) => a.bottom <= b.top + TOUCH && b.bottom <= a.top + TOUCH;
  const all = [...bands, ...finishes.filter((f) => bands.some((b) => touches(f, b)))].sort((a, b) => a.bottom - b.bottom);
  const out: Band[] = [];
  for (const b of all) {
    const last = out[out.length - 1];
    if (last && touches(last, b)) last.top = Math.max(last.top, b.top);
    else out.push({ ...b });
  }
  return out;
}

const flip = (part: PlanPart): PlanPart => ({ ...part, rings: part.rings.map((r) => r.map((p) => ({ x: p.x, y: -p.y }))) });
const round3 = (n: number) => +n.toFixed(3) + 0;

/** The strings of heights a section cut through `cut` carries; `section.crop` is everything the drawing shows. */
export function planSectionDimensions(cut: readonly PlanPart[], section: DetailInputs, s: SectionSettings): DimensionPlan {
  const none: DimensionPlan = { strings: [], ...(section.frame ? { frame: section.frame } : {}), skippedFacades: 0, droppedStrings: 0, droppedOpenings: 0, angle: 0, outline: [] };
  const up = section.up ?? 1;
  // Everything is read in heights that grow upward; the points go back to the drawing's y at the end.
  const parts = up === 1 ? cut : cut.map(flip);
  const walls = parts.filter((p) => p.kind === 'wall').flatMap((p) => p.rings.map(boxOf));
  if (walls.length === 0 || !section.floors?.length) return none;
  const [w0, w1] = [Math.min(...walls.map((b) => b.x0)), Math.max(...walls.map((b) => b.x1))];
  const [low, high] = up === 1 ? [section.crop.min.y, section.crop.max.y] : [-section.crop.max.y, -section.crop.min.y];
  const floors = distinct(section.floors.map((y) => y * up)).filter((y) => y >= low - FLOOR_NEAR && y <= high - TOUCH);
  if (floors.length === 0) return none;

  // The side the strings stand on: away from the level marks, then where the outer wall is nearest the drawing's edge, then paper left.
  const beyond = { x0: w0 - section.crop.min.x, x1: section.crop.max.x - w1 };
  const marked = { x0: (s.marks ?? []).filter((p) => p.x < w0).length, x1: (s.marks ?? []).filter((p) => p.x > w1).length };
  const paperLeft = (section.frame?.right ?? 1) === 1 ? 'x0' : 'x1', paperRight = paperLeft === 'x0' ? 'x1' : 'x0';
  const near = Math.abs(beyond.x0 - beyond.x1) < FACADE_ZONE ? paperLeft : beyond.x0 < beyond.x1 ? 'x0' : 'x1';
  const side = marked[near] > 0 && marked[near === paperLeft ? paperRight : paperLeft] === 0 ? (near === paperLeft ? paperRight : paperLeft) : near;
  const dir: 1 | -1 = side === 'x1' ? 1 : -1;
  const wall = side === 'x1' ? w1 : w0, edge = wall + (beyond[side] <= EDGE_MAX ? dir * Math.max(0, beyond[side]) : 0);

  // The line the clear heights are measured on: the one that meets most storeys' slabs, the nearest to that side among those.
  const floorOf = (b: Band) => floors.some((y) => Math.abs(b.top - y) <= FLOOR_NEAR);
  const serves = (b: Band) => floorOf(b) || floors.some((y) => Math.abs(b.bottom - y) <= FLOOR_NEAR);
  let best: { score: number; bands: Band[] } | null = null;
  for (let x = wall - dir * LINE_STEP; x > w0 && x < w1; x -= dir * LINE_STEP) {
    const bands = bandsAt(parts, x);
    if (!bands) continue;
    const score = bands.reduce((n, b) => n + (serves(b) ? 10 : b.bottom > floors[floors.length - 1] ? 5 : -1), 0);
    if (!best || score > best.score) best = { score, bands };
  }
  const bands = best?.bands ?? [];

  // Up from the lowest storey: its slab's top, or its level where the model has no slab under it.
  const storeys = floors.filter((y, i) => { const next = Math.min(...bands.map((b) => b.bottom).filter((q) => q > y + TOUCH), floors[i + 1] ?? Infinity); return i === floors.length - 1 || next - y >= STOREY_MIN; });
  const slabOf = (y: number) => bands.find((b) => Math.abs(b.top - y) <= FLOOR_NEAR);
  const ground = slabOf(storeys[0])?.top ?? storeys[0];
  // A model with no slabs (they are in the structural one) is measured from storey to storey.
  const slabs = bands.filter((b) => b.bottom > ground + TOUCH);
  const above = slabs.length > 0 ? slabs : storeys.slice(1).map((y): Band => ({ bottom: y, top: y }));
  // The top: of the outer wall and its coping under a flat roof, of the building under a pitched one.
  const inZone = (b: Box) => (side === 'x1' ? b.x1 > w1 - FACADE_ZONE : b.x0 < w0 + FACADE_ZONE);
  const solid = parts.filter((p) => p.kind !== 'door' && p.kind !== 'window').flatMap((p) => p.rings.map(boxOf));
  const pitched = parts.some((p) => (p.kind === 'roof' || p.kind === 'slab') && p.rings.some((r) => { const b = boxOf(r); return bandAt(r, (b.x0 + b.x1) / 2 + 1e-4) === 'sloped'; }));
  const top = Math.max(...(pitched ? solid : solid.filter(inZone)).map((b) => b.y1));
  const heights = distinct([ground, ...above.flatMap((b) => [b.bottom, b.top]), ...(top > ground ? [top] : [])]).filter((y) => y <= top + TOUCH);
  if (heights.length < 2) return none;

  // The doors and windows of the outer wall on that side, from each floor.
  const cutOpenings = parts.filter((p) => p.kind === 'door' || p.kind === 'window').map((p) => p.rings.map(boxOf).reduce((m, r) => ({ x0: Math.min(m.x0, r.x0), y0: Math.min(m.y0, r.y0), x1: Math.max(m.x1, r.x1), y1: Math.max(m.y1, r.y1) })))
    .filter((b) => inZone(b) && b.y0 >= ground - FLOOR_NEAR && b.y1 <= top).sort((a, b) => a.y0 - b.y0);
  const openings: Box[] = [];
  for (const b of cutOpenings) {
    const last = openings[openings.length - 1];
    if (last && b.y0 - last.y1 <= STACKED) last.y1 = Math.max(last.y1, b.y1);
    else openings.push({ ...b });
  }
  const tops = [ground, ...above.filter((b, i) => floorOf(b) || i === above.length - 1).map((b) => b.top)];
  const sills = openings.length > 0 ? distinct([...tops, ...openings.flatMap((b) => [b.y0, b.y1]), top]) : [];

  // The strings stand clear of the tags and notes beside the building, and so do their extension lines: they start beyond them.
  const beside = (s.clear ?? []).filter((c) => (side === 'x1' ? c.x1 > edge : c.x0 < edge) && Math.min(c.y0 * up, c.y1 * up) < top && Math.max(c.y0 * up, c.y1 * up) > ground);
  const reach = Math.max(0, ...beside.map((c) => (side === 'x1' ? c.x1 - edge : edge - c.x0)));
  const first = (s.firstMm ?? SECTION_FIRST_MM) * s.paperUnit, step = STEP_MM * s.paperUnit;
  const from = edge + dir * reach, offset = Math.max(first - reach, 3 * s.textHeight);
  const strings: PlannedString[] = [];
  const add = (name: string, kind: StringKind, values: readonly number[]) => {
    const points = values.map((y): Pt => ({ x: from, y: y * up }));
    if (up === -1) points.reverse();
    strings.push({ key: `${name}:${dir},${round3(edge)}@section`, kind, along: { x: 0, y: 1 }, outward: { x: dir, y: 0 }, points, offset: offset + strings.length * step, measures: points.slice(1).map(() => null) });
  };
  if (sills.length > distinct([...tops, top]).length) add('sills', 'inner', sills);
  add('clear', 'middle', heights);
  if (heights.length > 2) add('height', 'overall', [ground, heights[heights.length - 1]]);
  return { ...none, strings };
}
