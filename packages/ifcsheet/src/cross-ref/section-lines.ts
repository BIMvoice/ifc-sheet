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
import { SECTION_LINK, sectionMarkOfName, symbolParts } from './section-geometry.js';
import { sectionSymbolShapes } from './section-symbol.js';
import { XREF } from './section-marks.js';

/** Paper millimetres: the section letter's height, the line's overshoot past the building, and the length of each thick end. */
export const SECTION_LETTER_MM = 3;
const OVERSHOOT_MM = 6.5;
/** Clear space kept round a head, paper millimetres, and how many of them a line may be lifted out to clear what is in its way. */
const HEAD_MARGIN_MM = 2;
const LIFT_STEPS = 12;
const THICK_END_MM = 12;
/** Pen weights, paper millimetres: the thick ends of the cut line, and the poles and arrowheads. */
const END_WEIGHT_MM = 0.7;
const POLE_WEIGHT_MM = 0.35;
const EPS = 1e-9;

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
  /** What a head keeps clear of, however far out it stands: the plan's dimensions and its door and window symbols. The line is lifted out past them. */
  clearOf?: readonly CrossRefBox[];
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
  const turned = turnOf(plane);
  const flat = { ...plane, ...(turned ? { turn: turned } : {}) };
  const height = SECTION_LETTER_MM * paperUnit;
  const parts: DraftEntity[] = [];
  const heads: DraftEntity[] = [];
  const textBox = (p: Pt, text: string, h: number, rotation: number): Pt[] => textBoxIn(measure, p, text, h, rotation);
  for (const view of lineSections(views)) {
    const custom = view.plane.custom!;
    if (symbolParts(drafts, view.id).length > 0) continue;
    const [nx, , nz] = custom.normal;
    const c = customPlaneCenter(custom);
    const centre = { x: c[0], y: c[1], z: c[2] };
    const o = worldToDrawing(flat, centre);
    const along = worldToDrawing(flat, { x: centre.x - nz, y: centre.y, z: centre.z + nx });
    const looks = worldToDrawing(flat, { x: centre.x - nx, y: centre.y, z: centre.z - nz });
    const len = Math.hypot(along.x - o.x, along.y - o.y);
    if (len < EPS) continue;
    const u = { x: (along.x - o.x) / len, y: (along.y - o.y) / len };
    const span = clipLine(o, u, bounds);
    if (!span) continue;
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
    const base = OVERSHOOT_MM * paperUnit;
    const margin = HEAD_MARGIN_MM * paperUnit;
    const meets = (shapes: ReturnType<typeof sectionSymbolShapes>): boolean => {
      const boxes = obstacleBoxes(shapes.slice(1).map((shape, i) => ({ id: String(i), viewId: planViewId, layerId, shape, params: { [SECTION_LINK]: view.id } })), measure);
      return boxes.some((b) => (input.clearOf ?? []).some((c) => boxesOverlap(b, c, margin)));
    };
    let placed = symbolAt(base);
    for (let step = 1; step <= LIFT_STEPS && meets(placed.shapes); step++) placed = symbolAt(base + step * 2 * margin);
    const { a, b, shapes } = placed;
    if (shapes.length === 0) continue;
    // The thick ends: a stretch of the cut line from each end, never more than a third of it.
    const end = Math.min(THICK_END_MM * paperUnit, Math.hypot(b.x - a.x, b.y - a.y) / 3);
    const thick = [
      { type: 'line' as const, a, b: { x: a.x + u.x * end, y: a.y + u.y * end } },
      { type: 'line' as const, a: b, b: { x: b.x - u.x * end, y: b.y - u.y * end } },
    ];
    const id = `${planViewId}:section:${view.id}`;
    const made = [...shapes, ...thick].map((shape, i): DraftEntity => {
      const params: Record<string, DraftParamValue> = { [SECTION_LINK]: view.id };
      if (i === 0) params['o.lineType'] = 'dashdot';
      else if (shape.type === 'line' && i >= shapes.length) params['o.lineWeight'] = END_WEIGHT_MM;
      else if (shape.type === 'line') params['o.lineWeight'] = POLE_WEIGHT_MM;
      // The letters print at the viewport's annotation factor, so they are made `factor` times smaller here.
      const sized = shape.type === 'text' ? { ...shape, height: shape.height / factor } : shape;
      return { id: `${id}:${i}${XREF}`, viewId: planViewId, layerId, shape: sized, params };
    });
    parts.push(...made);
    // What stands outside the building: everything but the cut line and its thick ends.
    heads.push(...made.filter((d, i) => i > 0 && i < shapes.length));
  }
  // A letter's box is measured at the height it prints at.
  const obstacles = obstacleBoxes(heads.map((d) => (d.shape.type === 'text' ? { ...d, shape: { ...d.shape, height: d.shape.height * factor } } : d)), measure);
  return { parts, obstacles };
}
