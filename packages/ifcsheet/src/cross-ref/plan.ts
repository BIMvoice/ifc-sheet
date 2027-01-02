/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The cross-reference marks a plan prints, put together the one way a sheet and a test both do it: a section's "1 / A-301" beside
 * its letter, on the ground plan an elevation mark on each side of the building, and a room's interior elevations in the room, each placed clear of the plan's drafts, of
 * its door and window symbols (the swings reach past the wall) and of the marks placed before it. Pure (#619).
 */

import type { ProjectSheet, ProjectView } from '../document.js';
import type { DimAllMeasure } from '../dimall/measure.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import type { MarkStyle } from '../graphic-standard.js';
import { annotationFactor, viewportPaperUnit } from '../viewport-annotation.js';
import { cutColumnBoxes, dimensionObstacleBoxes, labelObstacleBoxes, obstacleBoxes, type CrossRefBox, type DrawnPlan } from './boxes.js';
import { elevationMarkDrafts, elevationMarkPlan, markedElevation, MARK_MARGIN_MM } from './elevation-marks.js';
import { interiorMarkDrafts, isInteriorElevation, markedOnPlan } from './interior-marks.js';
import { namedSections, placeSectionReferences, sectionReferenceDrafts } from './section-marks.js';
import { cutLineAmong, sectionLineMarks, sectionsWithLines, storedSectionEnds } from './section-lines.js';
import { sectionLink, symbolParts, withoutSectionLink } from './section-geometry.js';
import { REFERENCE_LAYER } from './reference-layer.js';
import type { DrawingPlane } from '../world-frame.js';

export interface PlanCrossRefs {
  /** The plan's own drafts (level marks already settled). */
  drafts: readonly DraftEntity[];
  view: ProjectView | undefined;
  views: readonly ProjectView[];
  sheets: readonly ProjectSheet[];
  /** The plan that carries the elevation marks (`elevationMarkPlan`), if any. */
  groundPlanId: string | undefined;
  /** The plan's drawing extent, drawing metres. */
  bounds: { min: Pt; max: Pt } | undefined;
  /** The scale denominator of the viewport that shows the plan. */
  viewportScale: number;
  /** What the plan draws over its cut that a mark keeps clear of: its door and window symbols (`overlayObstacleBoxes`, `openingObstacles`). */
  symbols?: readonly CrossRefBox[];
  /** The plan's drawing: a room's mark is never on a column it cuts, and clear of its lines (a stair, furniture, a beam above) where the room has a place for that. */
  drawn?: DrawnPlan | undefined;
  /** How a text is measured and which way the plan's screen runs (a plan: up -1). */
  measure: DimAllMeasure;
  /** How section and elevation marks are headed (the project's graphic standard, #447); absent: the arrow. */
  markStyle?: MarkStyle | undefined;
  /** The turn the plan is drawn at (`DrawingPlane.turn`, `turnOf`): its elevation marks face their elevations through it. */
  turn?: number;
  /** The plan's drawing plane, through which its section lines are drawn; absent: the plan seen from above, turned by `turn`. A site plan and a detail carry no section lines. */
  plane?: DrawingPlane;
}

/** The marks alone: the section references and elevation marks of a plan, each with an id ending `~xref`. Any other view's: none. */
export function crossReferenceMarks(input: PlanCrossRefs): DraftEntity[] {
  const { drafts, view, views, sheets, groundPlanId, bounds, viewportScale, measure } = input;
  const symbols = input.symbols ?? [];
  const paperUnit = viewportPaperUnit(viewportScale);
  const factor = view ? annotationFactor(viewportScale, view.scale) : 1;
  // An elevation mark or a section line stands outside the building's extent, so what lies wholly inside it, a margin in, cannot be in its way.
  const reach = MARK_MARGIN_MM * paperUnit;
  const outside = (b: CrossRefBox): boolean => !bounds
    || b.x0 < bounds.min.x + reach || b.y0 < bounds.min.y + reach || b.x1 > bounds.max.x - reach || b.y1 > bounds.max.y - reach;
  // The plan's dimensions: a mark stands clear of their figures, lines and ticks, past the outermost chain when it must.
  const dimensionBoxes = view ? dimensionObstacleBoxes(drafts, measure, factor).filter(outside) : [];
  // Its tags, room names and notes, which a mark is no more printed on than on a figure.
  const labels = view ? labelObstacleBoxes(drafts, measure, factor) : [];
  // The heads of the symbols the plan carries, at the height they print at: a reference stands as far from its own as beside a derived line.
  const storedHeads = views.filter((v) => v.kind === 'section').flatMap((v) => obstacleBoxes(symbolParts(drafts, v.id).slice(1).map((d) => (d.shape.type === 'text' ? { ...d, shape: { ...d.shape, height: d.shape.height * factor } } : d)), measure));
  // The stored symbols' references as they were placed; the derived section lines' (never stored) stand outside the building too.
  const stored = view?.kind === 'plan' ? sectionReferenceDrafts(drafts, views, sheets, { measure, obstacles: [...symbols, ...labels, ...dimensionBoxes, ...storedHeads], paperUnit, factor, markStyle: input.markStyle }) : [];
  const inner = bounds ? [{ x0: bounds.min.x, y0: bounds.min.y, x1: bounds.max.x, y1: bounds.max.y }] : [];
  // What the reference of a derived line keeps clear of, besides the lines themselves.
  const beside = [...symbols, ...inner, ...labels, ...dimensionBoxes, ...obstacleBoxes(stored, measure)];
  const lines = view?.kind === 'plan' && !view.site && !view.detail && bounds
    ? sectionLineMarks({ measure, planViewId: view.id, layerId: REFERENCE_LAYER.id, views, drafts, bounds, paperUnit, factor, markStyle: input.markStyle, plane: input.plane, turn: input.turn, symbols, clearOf: [...dimensionBoxes, ...[...symbols, ...labels].filter(outside)],
      referenceFits: (parts, heads, id) => !placeSectionReferences(parts, views, sheets, { measure, obstacles: [...beside, ...heads], paperUnit, factor, markStyle: input.markStyle }).crowded.has(id) })
    : { parts: [], obstacles: [] };
  const lineRefs = lines.parts.length ? sectionReferenceDrafts(lines.parts, views, sheets, { measure, obstacles: [...beside, ...lines.obstacles], paperUnit, factor, markStyle: input.markStyle }) : [];
  const refs = [...stored, ...lineRefs];
  // A derived part is shown without its claim to be a stored symbol's.
  const sections = [...lines.parts.map((d) => ({ ...d, params: withoutSectionLink(d.params) })), ...refs];
  const ends = view?.kind === 'plan' ? storedSectionEnds(view.id, drafts, views, paperUnit, symbols) : [];
  const withSections = refs.length ? [...drafts, ...refs] : [...drafts];
  const elevations = view && view.id === groundPlanId && bounds
    ? elevationMarkDrafts({
      measure, planViewId: view.id, layerId: REFERENCE_LAYER.id, views, sheets, bounds, paperUnit,
      factor, obstacles: [...obstacleBoxes(withSections, measure), ...lines.obstacles, ...dimensionBoxes, ...[...symbols, ...labels].filter(outside)],
      // Past the dimensions, and past the section heads that stand outside them.
      clearOf: [...dimensionBoxes, ...lines.obstacles, ...obstacleBoxes(refs, measure).filter(outside)], markStyle: input.markStyle, turn: input.turn,
    })
    : [];
  // A room's interior elevations are marked in the room, clear of all that is on the plan.
  const interiors = view?.kind === 'plan' && bounds && views.some((v) => isInteriorElevation(v) && markedOnPlan(v, view, views))
    ? interiorMarkDrafts({
      plan: view, layerId: REFERENCE_LAYER.id, views, sheets, bounds, paperUnit, factor, measure,
      plane: input.plane ?? { axis: 'y', position: 0, flipped: false, ...(input.turn ? { turn: input.turn } : {}) },
      obstacles: [...obstacleBoxes([...withSections, ...lines.parts, ...ends, ...elevations], measure), ...dimensionObstacleBoxes(drafts, measure, factor), ...labels, ...symbols.filter((b) => !b.dashed), ...(input.drawn ? cutColumnBoxes(input.drawn) : [])],
      lines: input.drawn?.lines ?? [],
    })
    : [];
  return [...ends, ...sections, ...elevations, ...interiors];
}

/**
 * Where the line of section `sectionId` runs on the plan, its heads clear of the plan's dimensions, whether or not the plan carries a
 * stored symbol of it: what the app lengthens a stored symbol to once the plan has dimensions. Null when the plan does not cross it.
 */
export function sectionLineEnds(input: PlanCrossRefs, sectionId: string): { a: Pt; b: Pt } | null {
  const drafts = input.drafts.filter((d) => sectionLink(d) !== sectionId);
  return input.view ? cutLineAmong(crossReferenceMarks({ ...input, drafts }), input.view.id, sectionId) : null;
}

/**
 * The views whose "n / sheet" the marks on plan `planViewId` print: the sections its section letters name and, on the plan
 * that carries them, every marked elevation, and the interior elevations of its own storey's rooms. What a sheet holding the plan changes with when another sheet is renumbered.
 */
export function viewsNamedOnPlan(planViewId: string, planDrafts: readonly DraftEntity[], views: readonly ProjectView[]): string[] {
  const ids = new Set([...namedSections(planDrafts, views), ...sectionsWithLines(views)]);
  if (elevationMarkPlan(views)?.id === planViewId) for (const v of views) if (markedElevation(v)) ids.add(v.id);
  const plan = views.find((v) => v.id === planViewId);
  if (plan) for (const v of views) if (isInteriorElevation(v) && markedOnPlan(v, plan, views)) ids.add(v.id);
  return [...ids].sort();
}
