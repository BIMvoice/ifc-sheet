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
import { anchorFor, boxesOverlap, boxOfPoints, halfAlong, type CrossRefBox } from './boxes.js';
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
}

/** One wall with a drawing: the way to it from the room, its label, and the part of the room in front of it, its corners in turn. */
interface Wall { view: InteriorElevationProjectView; way: Pt; ref: ViewReference; front: Pt[] }

const unit = (p: Pt): Pt => { const l = Math.hypot(p.x, p.y) || 1; return { x: p.x / l, y: p.y / l }; };
const middle = (pts: readonly Pt[]): Pt => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });

/** How far inside the convex `quad` the point is, negative outside it. */
function depthIn(quad: readonly Pt[], p: Pt): number {
  const c = middle(quad);
  let depth = Infinity;
  quad.forEach((a, i) => {
    const b = quad[(i + 1) % quad.length]!;
    const n = unit({ x: a.y - b.y, y: b.x - a.x });
    const side = (c.x - a.x) * n.x + (c.y - a.y) * n.y >= 0 ? 1 : -1;
    depth = Math.min(depth, side * ((p.x - a.x) * n.x + (p.y - a.y) * n.y));
  });
  return depth;
}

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
    /** The clear place in the room nearest the middle, in front of as many of the symbol's walls as can be. */
    const inRoom = (shape: readonly CrossRefBox[], clearMm: number): Pt | null => {
      const margin = clearMm * mm;
      const tries: { p: Pt; seen: number; far: number }[] = [];
      for (const front of fronts) {
        const box = boxOfPoints(front), c = middle(front);
        const step = Math.max(mm, (box.x1 - box.x0) / TRIES, (box.y1 - box.y0) / TRIES);
        const nx = Math.floor((box.x1 - box.x0) / 2 / step), ny = Math.floor((box.y1 - box.y0) / 2 / step);
        for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) {
          const p = { x: c.x + i * step, y: c.y + j * step };
          if (depthIn(front, p) > 0) tries.push({ p, seen: fronts.filter((f) => depthIn(f, p) > 0).length, far: Math.hypot(i, j) * step });
        }
      }
      const room = boxOfPoints(fronts.flat());
      const near = taken.filter((t) => boxesOverlap(room, t, margin));
      // Every corner of every part in the open floor in front of one of the walls: never over a wall.
      const onFloor = (b: CrossRefBox): boolean => fronts.some((f) => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }].every((q) => depthIn(f, q) >= margin));
      const fits = (p: Pt): boolean => { const boxes = shape.map((b) => moved(b, p)); return boxes.every(onFloor) && clearOf(boxes, near, margin); };
      return tries.sort((a, b) => b.seen - a.seen || a.far - b.far).find((t) => fits(t.p))?.p ?? null;
    };
    const oneSheet = walls.every((w) => w.ref.sheet === walls[0]!.ref.sheet);
    for (const short of oneSheet ? [false, true] : [false]) for (const clear of CLEAR_MM) {
      const p = inRoom(build(walls, { x: 0, y: 0 }, short).boxes, clear);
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
    const from = inRoom([end], CLEAR_MM[1]) ?? middleOf;
    const size = boxOfPoints(shape.flatMap((b) => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }]));
    const gap = OUTSIDE_CLEAR_MM * mm;
    const spots: { p: Pt; far: number }[] = [];
    for (let k = 0; k <= TRIES; k++) for (const shift of [0, 1, -1, 2, -2, 3, -3]) {
      const out = gap * (k + 1), s = shift * (size.x1 - size.x0 + gap);
      spots.push({ p: { x: from.x + s, y: bounds.min.y - out - size.y1 }, far: 0 }, { p: { x: from.x + s, y: bounds.max.y + out - size.y0 }, far: 0 },
        { p: { x: bounds.min.x - out - size.x1, y: from.y + s }, far: 0 }, { p: { x: bounds.max.x + out - size.x0, y: from.y + s }, far: 0 });
    }
    for (const s of spots) s.far = Math.hypot(s.p.x - from.x, s.p.y - from.y);
    // Of the places about as near as the nearest, the one whose leader crosses the least of what is in the room (its name, its dimensions).
    const clear = spots.sort((a, b) => a.far - b.far).filter((s) => clearOf(shape.map((b) => moved(b, s.p)), taken, gap));
    const inside = taken.filter((t) => boxesOverlap(boxOfPoints(fronts.flat()), t, 0));
    const crossed = (s: { p: Pt }): number => inside.filter((t) => passes(from, s.p, t)).length;
    const beside = clear.filter((s) => s.far <= clear[0]!.far * 1.5).map((s) => ({ ...s, crossed: crossed(s) })).sort((a, b) => a.crossed - b.crossed || a.far - b.far)[0]?.p;
    if (!beside) return;
    const made = build(walls, beside, true);
    const leader: (DraftShape | AnnotationShape)[] = [leaderTo(size, beside, from), { type: 'circle', c: from, r: dot }];
    out.push(...made.drafts, ...leader.map((l, i): DraftEntity => ({ id: `${plan.id}:elevation:${walls[0]!.view.id}${XREF}:${i + 2}`, viewId: plan.id, layerId, shape: l, params: {} })));
    taken.push(...made.boxes);
  };
  for (const walls of rooms.values()) symbolsOf(walls).forEach(place);
  return out;
}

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
