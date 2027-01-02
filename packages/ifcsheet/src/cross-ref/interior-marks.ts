/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The marks of a room's interior elevations, inside that room on its own storey's plan: a small circle with an arrow toward each wall that
 * has a drawing on a sheet, and the target "n / sheet" beyond the arrow. Where that does not fit clear of what is in the room, each arrow has
 * its number and the sheet stands once below; where that does not fit either, the symbol stands beside the building with a leader into the room. Made from the views alone as a sheet is drawn and never stored, like a facade's mark. Pure.
 */

import type { ElevationProjectView, InteriorElevation, PlanProjectView, ProjectSheet, ProjectView } from '../document.js';
import type { DimAllMeasure } from '../dimall/measure.js';
import { textBoxIn } from '../dimall/measure.js';
import type { AnnotationShape, DraftEntity, DraftShape, Pt } from '../draft-types.js';
import { worldToDrawing, type DrawingPlane } from '../drawing-frame.js';
import { anchorFor, boxesOverlap, boxOfPoints, halfAlong, type CrossRefBox, type DrawnPlan } from './boxes.js';
import { referenceLabel, viewReference, type ViewReference } from './reference.js';
import { XREF } from './section-marks.js';

/** An interior elevation: one wall of a room, seen from inside it. */
export type InteriorElevationProjectView = ElevationProjectView & { interior: InteriorElevation };
export const isInteriorElevation = (v: ProjectView): v is InteriorElevationProjectView => v.kind === 'elevation' && !v.detail && !!v.interior?.plane.custom;

/** Paper millimetres: the text, the circle's radius, an arrow's depth and half its width, the gap from arrow to label, and the clear space kept: the wider first. */
const TEXT_MM = 2.5, CIRCLE_MM = 1, ARROW_MM = 1.9, HALF_MM = 1, LABEL_GAP_MM = 0.5, CLEAR_MM = [1.8, 0.7] as const;
/** The radius of the dot a leader ends in, paper millimetres. */
const DOT_MM = 0.5;
/** Clear space kept round a symbol beside the building, paper millimetres. */
const OUTSIDE_CLEAR_MM = 3;
/** How far a piece of a slanting line may reach both ways, metres. */
const PIECE_M = 0.2;
/** Slack for lengths that are equal but for rounding, metres. */
const EPS = 1e-9;
/** The most places tried along a side of a room. */
const TRIES = 60;
/** Two levels this near in height are one storey, metres. */
const SAME_LEVEL_M = 0.01;
/** Two walls whose directions are this near (the cosine between them) face the same way: one symbol has one arrow for a direction. */
const SAME_WAY = 0.95;

/**
 * Whether the marks of `view`'s room stand on plan `plan`: a plan of the storey the room is on, which is the lowest one whose cut passes
 * through the room, so a hall two storeys high is marked on its own floor. Not on a site plan or a detail.
 */
export function markedOnPlan(view: InteriorElevationProjectView, plan: ProjectView, views: readonly ProjectView[]): boolean {
  const { min, max } = view.interior.crop;
  const cuts = (v: ProjectView): v is PlanProjectView => v.kind === 'plan' && !v.site && !v.detail && v.level.elevation + v.cutHeight > min.y && v.level.elevation + v.cutHeight < max.y;
  if (!cuts(plan)) return false;
  return views.every((v) => !cuts(v) || v.level.elevation > plan.level.elevation - SAME_LEVEL_M);
}

export interface InteriorMarkInput {
  plan: ProjectView;
  layerId: string;
  views: readonly ProjectView[];
  sheets: readonly Pick<ProjectSheet, 'number' | 'viewports'>[];
  /** The plan's drawing plane, through which a wall's place in the model is put on the plan. */
  plane: DrawingPlane;
  /** The plan's drawing extent, drawing metres: a symbol with no clear place in its room stands outside it. */
  bounds: { min: Pt; max: Pt };
  /** Model metres per paper millimetre in the viewport that shows the plan. */
  paperUnit: number;
  /** The viewport's scale over the plan's own: annotation text is multiplied by it when drawn. */
  factor: number;
  measure: DimAllMeasure;
  /** What is on the plan: its tags, dimensions, door swings, section lines and the facade marks. */
  obstacles: readonly CrossRefBox[];
  /** The lines the plan's drawing shows: clear of them too where the room has a place for that. */
  lines: DrawnPlan['lines'];
}

/** One wall with a drawing: the way to it from the room, its label, and the part of the room in front of it, its corners in turn. */
interface Wall { view: InteriorElevationProjectView; way: Pt; ref: ViewReference; front: Pt[] }

const unit = (p: Pt): Pt => { const l = Math.hypot(p.x, p.y) || 1; return { x: p.x / l, y: p.y / l }; };
const middle = (pts: readonly Pt[]): Pt => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });

/** A side of a convex area: its inward normal, and the least a point inside it has along that. */
interface Side { n: Pt; least: number }

/** The sides of the convex `quad`. */
function sidesOf(quad: readonly Pt[]): Side[] {
  const c = middle(quad);
  return quad.map((a, i) => {
    const b = quad[(i + 1) % quad.length]!, n = unit({ x: a.y - b.y, y: b.x - a.x });
    const s = (c.x - a.x) * n.x + (c.y - a.y) * n.y >= 0 ? 1 : -1;
    return { n: { x: s * n.x, y: s * n.y }, least: s * (a.x * n.x + a.y * n.y) };
  });
}

/** Whether the point is inside by more than `m`. */
const inside = (sides: readonly Side[], x: number, y: number): boolean => sides.every((s) => s.n.x * x + s.n.y * y > s.least);

/** The sides a symbol's middle must be within for its part `box` to be within `sides` by `margin`. */
const sidesFor = (sides: readonly Side[], box: CrossRefBox, margin: number): Side[] =>
  sides.map(({ n, least }) => ({ n, least: least + margin - Math.min(n.x * box.x0, n.x * box.x1) - Math.min(n.y * box.y0, n.y * box.y1) }));

/**
 * The wall of `view` on the plan. Its plane stands at the far side of what is clear in front of the wall, so between the two, the
 * wall's length wide, the room is open: nothing of another wall is there.
 */
function wallOf(view: InteriorElevationProjectView, plane: DrawingPlane, ref: ViewReference): Wall {
  const { custom, flipped } = view.interior.plane;
  const { normal, pickedAt, tangent } = custom!;
  const s = flipped ? 1 : -1;
  const at = (along: number, ahead: number): Pt => worldToDrawing(plane, {
    x: pickedAt[0] + tangent[0] * along + s * normal[0] * ahead, y: 0, z: pickedAt[2] + tangent[2] * along + s * normal[2] * ahead,
  });
  const { min, max } = view.interior.crop;
  const a = at(0, 0), b = at(0, 1);
  // The view sees a little into the wall (0.3 m, as the app makes it): short of that is the wall's face.
  const depth = Math.max(0, (view.viewDepth ?? 0) - 0.3);
  return { view, ref, way: unit({ x: b.x - a.x, y: b.y - a.y }), front: [at(min.x, 0), at(max.x, 0), at(max.x, depth), at(min.x, depth)] };
}

/** The walls of one room as symbols of at most one arrow a direction: a second wall facing the same way is the next symbol's. */
function symbolsOf(walls: readonly Wall[]): Wall[][] {
  const out: Wall[][] = [];
  for (const wall of walls) {
    const free = out.find((s) => s.every((w) => w.way.x * wall.way.x + w.way.y * wall.way.y < SAME_WAY));
    if (free) free.push(wall); else out.push([wall]);
  }
  return out;
}

export function interiorMarkDrafts(input: InteriorMarkInput): DraftEntity[] {
  const { plan, layerId, views, sheets, plane, bounds, paperUnit: mm, factor, measure } = input;
  const viewIds = new Set(views.map((v) => v.id));
  const rooms = new Map<string, Wall[]>();
  for (const view of views) {
    if (!isInteriorElevation(view) || !markedOnPlan(view, plan, views)) continue;
    const ref = viewReference(view.id, viewIds, sheets);
    if (!ref) continue;
    const walls = rooms.get(view.interior.room) ?? [];
    walls.push(wallOf(view, plane, ref));
    rooms.set(view.interior.room, walls);
  }
  const taken = [...input.obstacles];
  const out: DraftEntity[] = [];
  const textH = TEXT_MM * mm;

  /** The symbol about `c`: its drafts, and the boxes it fills (each arrow, each label, the circle). `short`: the arrows' numbers, and their one sheet below. */
  const build = (walls: readonly Wall[], c: Pt, short: boolean): { drafts: DraftEntity[]; boxes: CrossRefBox[] } => {
    const r = CIRCLE_MM * mm, gap = LABEL_GAP_MM * mm, tip = r + ARROW_MM * mm, half = HALF_MM * mm;
    const drafts: DraftEntity[] = [], boxes: CrossRefBox[] = [{ x0: c.x - r, y0: c.y - r, x1: c.x + r, y1: c.y + r }];
    const text = (id: string, at: Pt, label: string, rotation: number): void => {
      const p = anchorFor(measure, at, label, textH, rotation);
      drafts.push({ id, viewId: plan.id, layerId, shape: { type: 'text', p, text: label, height: textH / factor, rotation }, params: {} });
      boxes.push(boxOfPoints(textBoxIn(measure, p, label, textH, rotation)));
    };
    walls.forEach(({ view, way, ref }, k) => {
      const at = (ahead: number, side: number): Pt => ({ x: c.x + way.x * ahead - way.y * side, y: c.y + way.y * ahead + way.x * side });
      const arrow = [at(tip, 0), at(r, -half), at(r, half)];
      boxes.push(boxOfPoints(arrow));
      const id = `${plan.id}:elevation:${view.id}${XREF}`;
      const shapes: (DraftShape | AnnotationShape)[] = [{ type: 'hatch', loops: [arrow], pattern: 'SOLID', scale: 1, angle: 0 }, ...(k === 0 ? [{ type: 'circle' as const, c, r }] : [])];
      shapes.forEach((shape, i) => drafts.push({ id: `${id}:${i}`, viewId: plan.id, layerId, shape, params: {} }));
      // A reference beside an arrow to the left or right runs up the sheet, so the symbol is as narrow as it is high.
      const label = short ? ref.drawing : referenceLabel(ref), rotation = !short && Math.abs(way.x) > Math.abs(way.y) ? -Math.PI / 2 : 0;
      const box = textBoxIn(measure, { x: 0, y: 0 }, label, textH, rotation), ahead = tip + gap + halfAlong(box, way);
      // The references go round the symbol, each starting where the one before it ends, so no two meet at a corner.
      const long = halfAlong(box, { x: -way.y, y: way.x }), aside = short ? 0 : Math.max(0, long - tip + gap);
      text(`${id}:label`, at(ahead, aside), label, rotation);
    });
    if (short) {
      const below = Math.max(...boxes.map((b) => b.y1)), sheet = walls[0]!.ref.sheet;
      text(`${plan.id}:elevation:${walls[0]!.view.id}${XREF}:8`, { x: c.x, y: below + gap + halfAlong(textBoxIn(measure, { x: 0, y: 0 }, sheet, textH, 0), { x: 0, y: 1 }) }, sheet, 0);
    }
    return { drafts, boxes };
  };
  const moved = (b: CrossRefBox, d: Pt): CrossRefBox => ({ x0: b.x0 + d.x, y0: b.y0 + d.y, x1: b.x1 + d.x, y1: b.y1 + d.y });
  const clearOf = (boxes: readonly CrossRefBox[], near: readonly CrossRefBox[], margin: number): boolean => boxes.every((b) => near.every((t) => !boxesOverlap(b, t, margin)));

  /** Puts the symbol of `walls` on the plan. */
  const place = (walls: readonly Wall[]): void => {
    const fronts = walls.map((w) => w.front);
    const open = fronts.map(sidesOf), floor = boxOfPoints(fronts.flat());
    /** The clear place in the room nearest the middle, in front of as many of the symbol's walls as can be. */
    const inRoom = (shape: readonly CrossRefBox[], clearMm: number, drawn: readonly CrossRefBox[]): Pt | null => {
      const margin = clearMm * mm;
      // Where the middle of the symbol can be for its parts to lie on the floor at all: the rest of the room is not tried.
      const size = around(shape), lo = { x: floor.x0 + margin - size.x0 - EPS, y: floor.y0 + margin - size.y0 - EPS }, hi = { x: floor.x1 - margin - size.x1 + EPS, y: floor.y1 - margin - size.y1 + EPS };
      if (lo.x > hi.x || lo.y > hi.y) return null;
      // Every part in the open floor in front of one of the walls, so never over a wall: as limits for the middle, by part and wall.
      const onFloor = shape.map((b) => open.map((sides) => sidesFor(sides, b, margin)));
      // And for each thing in the room and each part, the box the middle must stay out of.
      const shut = [...taken.filter((t) => boxesOverlap(floor, t, margin)), ...drawn].flatMap((t) => shape.map((b): CrossRefBox => ({ x0: t.x0 - b.x1 - margin, y0: t.y0 - b.y1 - margin, x1: t.x1 - b.x0 + margin, y1: t.y1 - b.y0 + margin })))
        .filter((t) => t.x0 < hi.x && t.x1 > lo.x && t.y0 < hi.y && t.y1 > lo.y);
      const lies = (x: number, y: number): boolean => onFloor.every((part) => part.some((sides) => sides.every((s) => s.n.x * x + s.n.y * y >= s.least)));
      let best: Pt | null = null, bestSeen = 0, bestFar = Infinity;
      fronts.forEach((front, k) => {
        const box = boxOfPoints(front), c = middle(front);
        const step = Math.max(mm, (box.x1 - box.x0) / TRIES, (box.y1 - box.y0) / TRIES);
        const nx = Math.floor((box.x1 - box.x0) / 2 / step), ny = Math.floor((box.y1 - box.y0) / 2 / step);
        const i1 = Math.min(nx, Math.floor((hi.x - c.x) / step)), j1 = Math.min(ny, Math.floor((hi.y - c.y) / step));
        const i0 = Math.max(-nx, Math.ceil((lo.x - c.x) / step));
        // What is in the way at each step across the room, put there once.
        const columns: CrossRefBox[][] = Array.from({ length: Math.max(0, i1 - i0 + 1) }, () => []);
        for (const t of shut) for (let i = Math.max(i0, Math.floor((t.x0 - c.x) / step)), end = Math.min(i1, Math.ceil((t.x1 - c.x) / step)); i <= end; i++) {
          const x = c.x + i * step;
          if (x > t.x0 && x < t.x1) columns[i - i0]!.push(t);
        }
        for (let i = i0; i <= i1; i++) {
          const x = c.x + i * step, across = columns[i - i0]!;
          for (let j = Math.max(-ny, Math.ceil((lo.y - c.y) / step)); j <= j1; j++) {
            const y = c.y + j * step;
            // What is in the way here is in the way up to its far edge: the next place tried is there.
            const hit = across.find((t) => y > t.y0 && y < t.y1);
            if (hit) { j = Math.max(j, Math.floor((hit.y1 - c.y) / step) - 1); continue; }
            const far = Math.hypot(i, j) * step;
            if ((bestSeen === fronts.length && far >= bestFar) || !inside(open[k]!, x, y)) continue;
            const seen = open.reduce((n, sides) => n + (inside(sides, x, y) ? 1 : 0), 0);
            if (seen < bestSeen || (seen === bestSeen && far >= bestFar) || !lies(x, y)) continue;
            best = { x, y }; bestSeen = seen; bestFar = far;
          }
        }
      });
      return best;
    };
    const oneSheet = walls.every((w) => w.ref.sheet === walls[0]!.ref.sheet);
    const drawn = linesIn(floor, input.lines);
    for (const lines of drawn.length ? [drawn, []] : [[]]) for (const short of oneSheet ? [false, true] : [false]) for (const clear of CLEAR_MM) {
      const p = inRoom(build(walls, { x: 0, y: 0 }, short).boxes, clear, lines);
      if (!p) continue;
      const made = build(walls, p, short);
      out.push(...made.drafts); taken.push(...made.boxes);
      return;
    }
    // Walls on two sheets: a symbol for each sheet is smaller, and may fit.
    if (!oneSheet) {
      for (const sheet of new Set(walls.map((w) => w.ref.sheet))) place(walls.filter((w) => w.ref.sheet === sheet));
      return;
    }
    const shape = build(walls, { x: 0, y: 0 }, true).boxes;
    // Beside the building: straight out from the room on the nearest side with a clear place, a margin further at a time.
    const middleOf = middle(walls.reduce((best, w) => (area(w.front) > area(best) ? w.front : best), walls[0]!.front));
    // The leader ends in a clear spot of the room, not on its name.
    const dot = DOT_MM * mm, end: CrossRefBox = { x0: -dot, y0: -dot, x1: dot, y1: dot };
    const from = inRoom([end], CLEAR_MM[1], []) ?? middleOf;
    const size = around(shape);
    const gap = OUTSIDE_CLEAR_MM * mm;
    const spots: { p: Pt; far: number }[] = [];
    for (let k = 0; k <= TRIES; k++) for (const shift of [0, 1, -1, 2, -2, 3, -3]) {
      const out = gap * (k + 1), s = shift * (size.x1 - size.x0 + gap);
      spots.push({ p: { x: from.x + s, y: bounds.min.y - out - size.y1 }, far: 0 }, { p: { x: from.x + s, y: bounds.max.y + out - size.y0 }, far: 0 },
        { p: { x: bounds.min.x - out - size.x1, y: from.y + s }, far: 0 }, { p: { x: bounds.max.x + out - size.x0, y: from.y + s }, far: 0 });
    }
    for (const s of spots) s.far = Math.hypot(s.p.x - from.x, s.p.y - from.y);
    // Of the places about as near as the nearest, the one whose leader crosses the least of what is in the room (its name, its dimensions).
    const beyond = taken.filter((t) => t.x0 < bounds.min.x + EPS || t.y0 < bounds.min.y + EPS || t.x1 > bounds.max.x - EPS || t.y1 > bounds.max.y - EPS);
    const clear: { p: Pt; far: number }[] = [];
    for (const s of spots.sort((a, b) => a.far - b.far)) {
      if (clear.length && s.far > clear[0]!.far * 1.5) break;
      const whole = moved(size, s.p), near = beyond.filter((t) => boxesOverlap(whole, t, gap));
      if (clearOf(shape.map((b) => moved(b, s.p)), near, gap)) clear.push(s);
    }
    const inTheRoom = taken.filter((t) => boxesOverlap(floor, t, 0));
    const crossed = (s: { p: Pt }): number => inTheRoom.filter((t) => passes(from, s.p, t)).length;
    const beside = clear.map((s) => ({ ...s, crossed: crossed(s) })).sort((a, b) => a.crossed - b.crossed || a.far - b.far)[0]?.p;
    if (!beside) return;
    const made = build(walls, beside, true);
    const leader: (DraftShape | AnnotationShape)[] = [leaderTo(size, beside, from), { type: 'circle', c: from, r: dot }];
    out.push(...made.drafts, ...leader.map((l, i): DraftEntity => ({ id: `${plan.id}:elevation:${walls[0]!.view.id}${XREF}:${i + 2}`, viewId: plan.id, layerId, shape: l, params: {} })));
    taken.push(...made.boxes);
  };
  for (const walls of rooms.values()) symbolsOf(walls).forEach(place);
  return out;
}

/** The boxes of the lines that pass through `floor`; a slanting one a piece at a time, so the empty corners beside it are not taken. */
function linesIn(floor: CrossRefBox, lines: DrawnPlan['lines']): CrossRefBox[] {
  const out: CrossRefBox[] = [];
  for (const { line: { start: a, end: b } } of lines) {
    if (Math.max(a.x, b.x) < floor.x0 || Math.min(a.x, b.x) > floor.x1 || Math.max(a.y, b.y) < floor.y0 || Math.min(a.y, b.y) > floor.y1) continue;
    const n = Math.max(1, Math.ceil(Math.min(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / PIECE_M));
    for (let i = 0; i < n; i++) {
      const piece = boxOfPoints([i, i + 1].map((k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })));
      if (boxesOverlap(piece, floor, 0)) out.push(piece);
    }
  }
  return out;
}

/** The box round `boxes`. */
const around = (boxes: readonly CrossRefBox[]): CrossRefBox => boxOfPoints(boxes.flatMap((b) => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }]));

const area = (q: readonly Pt[]): number => Math.hypot(q[1]!.x - q[0]!.x, q[1]!.y - q[0]!.y) * Math.hypot(q[2]!.x - q[1]!.x, q[2]!.y - q[1]!.y);

/** Whether the line from `a` to `b` passes through the box `t`. */
function passes(a: Pt, b: Pt, t: CrossRefBox): boolean {
  let from = 0, to = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, t.x0, t.x1], [a.y, b.y - a.y, t.y0, t.y1]] as const) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    from = Math.max(from, Math.min((lo - p) / d, (hi - p) / d)); to = Math.min(to, Math.max((lo - p) / d, (hi - p) / d));
  }
  return from <= to;
}

/** The leader from the edge of the symbol at `c` (its box `size` about it) to the point `to` in the room. */
function leaderTo(size: CrossRefBox, c: Pt, to: Pt): DraftShape {
  const d = { x: to.x - c.x, y: to.y - c.y };
  const t = Math.min(d.x > 0 ? size.x1 / d.x : d.x < 0 ? size.x0 / d.x : Infinity, d.y > 0 ? size.y1 / d.y : d.y < 0 ? size.y0 / d.y : Infinity, 1);
  return { type: 'line', a: { x: c.x + d.x * t, y: c.y + d.y * t }, b: to };
}
