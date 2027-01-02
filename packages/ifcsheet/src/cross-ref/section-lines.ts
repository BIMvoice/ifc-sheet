/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The section lines on a plan: where each section's cut plane crosses the plan, drawn as the symbol of a section (`sectionSymbolShapes`)
 * the way ISO 128-40 has it: a chain line across the building, thick at both ends, an arrow at each end pointing the way the
 * section looks and the section's letter beside it. Made fresh from the sections' planes every time a sheet is drawn and never
 * stored, so a section that is moved or renamed takes its line with it, as the elevation marks follow theirs (#619). A section whose
 * symbol the plan already carries (drawn with the SECTION command) is not drawn twice. Pure.
 */

import { textBoxIn, type DimAllMeasure } from '../dimall/measure.js';
import type { DraftEntity, DraftParamValue, Pt } from '../draft-types.js';
import type { ProjectView, SectionProjectView } from '../document.js';
import type { MarkStyle } from '../graphic-standard.js';
import { customPlaneCenter } from '../section-plane.js';
import { turnOf, worldToDrawing, type DrawingPlane } from '../world-frame.js';
import { boxesOverlap, obstacleBoxes, type CrossRefBox } from './boxes.js';
import { placementOf, SECTION_LINK, sectionMarkOfName, symbolParts } from './section-geometry.js';
import { sectionSymbolShapes } from './section-symbol.js';
import { XREF } from './section-marks.js';

/** Paper millimetres: the section letter's height, the line's overshoot past the building, and the length of each thick end. */
export const SECTION_LETTER_MM = 3;
export const SECTION_OVERSHOOT_MM = 6.5;
/** Clear space kept round a head, paper millimetres, and how many of them a line may be lifted out to clear what is in its way. */
const HEAD_MARGIN_MM = 2;
const LIFT_STEPS = 12;
const THICK_END_MM = 12;
/** The least a thick end is shortened to before a door or window symbol, and the clear space it leaves, paper millimetres. */
const THICK_END_MIN_MM = 4;
const SYMBOL_GAP_MM = 0.5;
/** Pen weights, paper millimetres: the thick ends of the cut line, and the poles and arrowheads. */
const END_WEIGHT_MM = 0.7;
const POLE_WEIGHT_MM = 0.35;
const EPS = 1e-9;

/** The pen of part `i` of a section's symbol (`sectionSymbolShapes`), as a draft's parameters: the cut line a chain line, the poles and arrowheads their own weight. */
export function sectionPartPen(shape: { type: string }, i: number): Record<string, DraftParamValue> {
  if (i === 0) return { 'o.lineType': 'dashdot' };
  return shape.type === 'line' ? { 'o.lineWeight': POLE_WEIGHT_MM } : {};
}

/**
 * The thick ends of a cut line `a`-`b`: a stretch of it from each end, never more than a third of it, and stopping short of the first
 * of `symbols` (a door leaf or its swing, a window) the line runs into, so the heavy stroke does not cover it. Never under `THICK_END_MIN_MM`.
 */
function thickEnds(a: Pt, b: Pt, paperUnit: number, symbols: readonly CrossRefBox[] = []): { type: 'line'; a: Pt; b: Pt }[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const full = Math.min(THICK_END_MM * paperUnit, len / 3);
  const gap = SYMBOL_GAP_MM * paperUnit;
  const from = (p: Pt, q: Pt): { type: 'line'; a: Pt; b: Pt } => {
    const u = { x: (q.x - p.x) / (len || 1), y: (q.y - p.y) / (len || 1) };
    let end = full;
    for (const s of symbols) {
      const hit = clipLine(p, u, { min: { x: s.x0 - gap, y: s.y0 - gap }, max: { x: s.x1 + gap, y: s.y1 + gap } });
      if (hit && hit[1] > 0) end = Math.min(end, hit[0]);
    }
    end = Math.max(end, Math.min(THICK_END_MIN_MM * paperUnit, full));
    return { type: 'line', a: p, b: { x: p.x + u.x * end, y: p.y + u.y * end } };
  };
  return [from(a, b), from(b, a)];
}

/**
 * The thick ends of the section symbols stored on plan `planViewId`: a stored symbol holds the cut line, its poles and its letters, and
 * the ends are drawn with it here, so a plan that carries the symbol prints the mark the other plans derive.
 */
export function storedSectionEnds(planViewId: string, drafts: readonly DraftEntity[], views: readonly ProjectView[], paperUnit: number, symbols: readonly CrossRefBox[] = []): DraftEntity[] {
  return views.flatMap((view) => {
    const parts = view.kind === 'section' ? symbolParts(drafts, view.id) : [];
    const at = placementOf(parts);
    if (!at) return [];
    return thickEnds(at.a, at.b, paperUnit, symbols).map((shape, i): DraftEntity => ({
      id: `${linePrefix(planViewId, view.id)}:${parts.length + i}${XREF}`, viewId: planViewId, layerId: parts[0]!.layerId, shape, params: { 'o.lineWeight': END_WEIGHT_MM },
    }));
  });
}

/** The sections a plan can show a line for: a vertical plane cut through the model on a line (the SECTION command's and the set's own). */
const lineSections = (views: readonly ProjectView[]): SectionProjectView[] => views.flatMap((v) => (v.kind === 'section' && !v.detail && verticalPlane(v) ? [v] : []));

function verticalPlane(v: SectionProjectView): boolean {
  const n = v.plane?.custom?.normal;
  return !!n && Math.abs(n[1]) < 1e-6 && Math.hypot(n[0], n[2]) > EPS;
}

/** Every section a plan carries a derived line for: the views whose "n / sheet" those lines print. */
export const sectionsWithLines = (views: readonly ProjectView[]): string[] => lineSections(views).map((v) => v.id);

/** The part of the line `p + t * u` inside `box`: its two `t`, or `null` when it misses the box. */
function clipLine(p: Pt, u: Pt, box: { min: Pt; max: Pt }): [number, number] | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (const [o, d, lo, hi] of [[p.x, u.x, box.min.x, box.max.x], [p.y, u.y, box.min.y, box.max.y]] as const) {
    if (Math.abs(d) < EPS) {
      if (o < lo || o > hi) return null;
      continue;
    }
    const [a, b] = [(lo - o) / d, (hi - o) / d];
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t1 - t0 > EPS && Number.isFinite(t0) && Number.isFinite(t1) ? [t0, t1] : null;
}

/** A plane as a plan's section lines are drawn through: square to the building but for its turn. */
const flatOf = (plane: DrawingPlane): DrawingPlane => { const turn = turnOf(plane); return { ...plane, ...(turn ? { turn } : {}) }; };

/** Where the cut line of `view` runs on the plan drawn on `flat`: a point on it, its direction, the way it looks, and the part of it inside `bounds`; null when it misses them. */
function cutLineOf(view: SectionProjectView, flat: DrawingPlane, bounds: { min: Pt; max: Pt }): { o: Pt; u: Pt; looks: Pt; span: [number, number] } | null {
  const custom = view.plane.custom!;
  const [nx, , nz] = custom.normal;
  const c = customPlaneCenter(custom);
  const centre = { x: c[0], y: c[1], z: c[2] };
  const o = worldToDrawing(flat, centre);
  const along = worldToDrawing(flat, { x: centre.x - nz, y: centre.y, z: centre.z + nx });
  const looks = worldToDrawing(flat, { x: centre.x - nx, y: centre.y, z: centre.z - nz });
  const len = Math.hypot(along.x - o.x, along.y - o.y);
  if (len < EPS) return null;
  const u = { x: (along.x - o.x) / len, y: (along.y - o.y) / len };
  const span = clipLine(o, u, bounds);
  return span && { o, u, looks, span };
}

/** The cut lines a sheet will draw across `bounds` on the plan `view` (`sectionLineMarks`), which are never stored: what a tag placed before them keeps off. */
export function sectionCutLines(view: ProjectView, views: readonly ProjectView[], drafts: readonly DraftEntity[], plane: DrawingPlane, bounds: { min: Pt; max: Pt }): { a: Pt; b: Pt }[] {
  if (view.kind !== 'plan' || view.site || view.detail) return [];
  const flat = flatOf(plane);
  return lineSections(views).flatMap((v) => {
    const line = symbolParts(drafts, v.id).length > 0 ? null : cutLineOf(v, flat, bounds);
    if (!line) return [];
    const at = (t: number): Pt => ({ x: line.o.x + line.u.x * t, y: line.o.y + line.u.y * t });
    return [{ a: at(line.span[0]), b: at(line.span[1]) }];
  });
}

/** What the ids of the parts of a section's derived line on a plan start with; part 0 is the cut line. */
const linePrefix = (planViewId: string, sectionId: string): string => `${planViewId}:section:${sectionId}`;

/** The ends of the cut line of section `sectionId` among the marks of a plan (`crossReferenceMarks`); null when they hold none. */
export function cutLineAmong(marks: readonly DraftEntity[], planViewId: string, sectionId: string): { a: Pt; b: Pt } | null {
  const cut = marks.find((d) => d.id === `${linePrefix(planViewId, sectionId)}:0${XREF}`);
  return cut?.shape.type === 'line' ? { a: cut.shape.a, b: cut.shape.b } : null;
}

export interface SectionLineInput {
  measure: DimAllMeasure;
  planViewId: string;
  layerId: string;
  views: readonly ProjectView[];
  /** The plan's own drafts: a section whose symbol is among them is not drawn again. */
  drafts: readonly DraftEntity[];
  /** The plan's drawing extent, drawing metres. */
  bounds: { min: Pt; max: Pt };
  /** Model metres per paper millimetre in the viewport that shows the plan, and the viewport's scale over the plan's own. */
  paperUnit: number;
  factor: number;
  markStyle?: MarkStyle | undefined;
  /** The plan's door and window symbols, which the thick ends stop short of. */
  symbols?: readonly CrossRefBox[];
  /** What a head keeps clear of, however far out it stands: the plan's dimensions and its door and window symbols. The line is lifted out past them. */
  clearOf?: readonly CrossRefBox[];
  /** Whether the "1 / A-301" of section `id` finds a clear place beside its letters among `parts`, clear of `heads`; absent: always. The line is lifted out until it does too. */
  referenceFits?(parts: readonly DraftEntity[], heads: readonly CrossRefBox[], id: string): boolean;
  /** The plan's drawing plane, or just its turn (a plan square to the building). */
  plane?: DrawingPlane | undefined;
  turn?: number | undefined;
}

export interface SectionLineMarks {
  /** Every part of every line, each a draft tied to its section (`sectionOf`), the cut lines first: what `sectionReferenceDrafts` reads the letters from. */
  parts: DraftEntity[];
  /** What the elevation marks keep clear of: the heads of the lines, not the cut lines across the building. */
  obstacles: CrossRefBox[];
}

/** The lines of the sections on this plan (`SectionLineMarks`); none for a section the plan does not cross or already carries. */
export function sectionLineMarks(input: SectionLineInput): SectionLineMarks {
  const { measure, planViewId, layerId, views, drafts, bounds, paperUnit, factor } = input;
  const plane: DrawingPlane = input.plane ?? { axis: 'y', position: 0, flipped: false, turn: input.turn ?? 0 };
  const flat = flatOf(plane);
  const height = SECTION_LETTER_MM * paperUnit;
  const parts: DraftEntity[] = [];
  // The heads of the lines at the height they print at: everything but the cut lines and their thick ends.
  const obstacles: CrossRefBox[] = [];
  const textBox = (p: Pt, text: string, h: number, rotation: number): Pt[] => textBoxIn(measure, p, text, h, rotation);
  for (const view of lineSections(views)) {
    if (symbolParts(drafts, view.id).length > 0) continue;
    const line = cutLineOf(view, flat, bounds);
    if (!line) continue;
    const { o, u, looks, span } = line;
    const reach = (lift: number): { a: Pt; b: Pt } => ({
      a: { x: o.x + u.x * (span[0] - lift), y: o.y + u.y * (span[0] - lift) },
      b: { x: o.x + u.x * (span[1] + lift), y: o.y + u.y * (span[1] + lift) },
    });
    const symbolAt = (lift: number): { a: Pt; b: Pt; shapes: ReturnType<typeof sectionSymbolShapes> } => {
      const ends = reach(lift);
      const mid = { x: (ends.a.x + ends.b.x) / 2, y: (ends.a.y + ends.b.y) / 2 };
      const side = { x: mid.x + looks.x - o.x, y: mid.y + looks.y - o.y };
      return { ...ends, shapes: sectionSymbolShapes(ends.a, ends.b, side, sectionMarkOfName(view.name), height, input.markStyle ?? 'arrow', textBox) };
    };
    // The heads stand outside the building, clear of the plan's dimensions: the line is taken out a step at a time until they do.
    const base = SECTION_OVERSHOOT_MM * paperUnit;
    const margin = HEAD_MARGIN_MM * paperUnit;
    const headBoxes = (shapes: ReturnType<typeof sectionSymbolShapes>): CrossRefBox[] =>
      obstacleBoxes(shapes.slice(1).map((shape, i) => ({ id: String(i), viewId: planViewId, layerId, shape, params: { [SECTION_LINK]: view.id } })), measure);
    const id = linePrefix(planViewId, view.id);
    const partsOf = ({ a, b, shapes }: ReturnType<typeof symbolAt>): DraftEntity[] => {
      return [...shapes, ...thickEnds(a, b, paperUnit, input.symbols)].map((shape, i): DraftEntity => {
        const params = { [SECTION_LINK]: view.id, ...(i < shapes.length ? sectionPartPen(shape, i) : { 'o.lineWeight': END_WEIGHT_MM }) };
        // The letters print at the viewport's annotation factor, so they are made `factor` times smaller here.
        const sized = shape.type === 'text' ? { ...shape, height: shape.height / factor } : shape;
        return { id: `${id}:${i}${XREF}`, viewId: planViewId, layerId, shape: sized, params };
      });
    };
    // The nearest place clear for the head and its reference; else the nearest clear for the head alone; else as far out as it goes.
    let headClear: ReturnType<typeof symbolAt> | null = null;
    let placed: ReturnType<typeof symbolAt> | null = null;
    let last = symbolAt(base);
    for (let step = 0; step <= LIFT_STEPS && !placed; step++) {
      last = symbolAt(base + step * 2 * margin);
      const boxes = headBoxes(last.shapes);
      if (boxes.some((b) => (input.clearOf ?? []).some((c) => boxesOverlap(b, c, margin)))) continue;
      headClear ??= last;
      if (input.referenceFits?.([...parts, ...partsOf(last)], [...obstacles, ...boxes], view.id) ?? true) placed = last;
    }
    const chosen = placed ?? headClear ?? last;
    const { shapes } = chosen;
    if (shapes.length === 0) continue;
    parts.push(...partsOf(chosen));
    obstacles.push(...headBoxes(shapes));
  }
  return { parts, obstacles };
}
