/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Making a section from a line on a plan: the section view and its symbol on
 * the plan, as one step. The SECTION command and the proposed sections
 * (`project/section-proposals.ts`) both come through here, so a section made
 * either way is the same thing.
 */

import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { CUT_OVERHANG_M, graphicStandardOf, markStyleOf, REFERENCE_LAYER, SECTION_LETTER_MM, SECTION_OVERSHOOT_MM, sectionPartPen, sectionPlaneThrough } from '@bimvoice/ifcsheet';
import { addProjectView, useProjectStore } from '@/project/project-store';
import { styledParams } from '@/project/drafting-standards';
import { viewPlaneConfig } from '@/project/view-plane-config';
import type { SectionProposal } from '@/project/section-proposals';
import type { PlanProjectView, ProjectLevel } from '@/project/types';
import { editDrafts, newDraft, runAsOneUndoStep } from './draft-store';
import type { CustomSectionPlane } from '@/store/section-types';
import { drawingToWorld, worldToDrawing } from './frame';
import { nextSectionMark, sectionMarkOf, sectionSymbolShapes, sectionViewName } from './section-symbol';
import type { DraftParamValue, Pt } from './types';

/** The vertical section plane through a plan line, looking toward `side`. `null` for a degenerate line. */
export function sectionPlaneFromLine(plan: SectionPlaneConfig, a: Pt, b: Pt, side: Pt): CustomSectionPlane | null {
  // The plane itself is the engine's (`section-plane.ts`); this maps the plan's drawing points to the world.
  return sectionPlaneThrough(drawingToWorld(plan, a), drawingToWorld(plan, b), drawingToWorld(plan, side));
}

export interface SectionOnPlan {
  /** The plan the line is drawn on, and its drawing plane. */
  planViewId: string;
  plan: SectionPlaneConfig;
  /** The cut line and a point on the side the section looks toward, plan drawing coordinates. */
  a: Pt;
  b: Pt;
  side: Pt;
  layerId: string;
  /** Text height of the symbol's names, drawing units. */
  textHeight: number;
  /** Text and dimension style current where it is drawn. */
  styles?: { textStyle?: string; dimStyle?: string };
  /** What it cuts through, for people: "Through the stair". */
  through?: string;
}

/** Make the section and leave its symbol on the plan. `null` for a degenerate line. */
export function createSectionOnPlan(input: SectionOnPlan): string | null {
  let made: string | null = null;
  // The view and its symbol on the plan are one step, as the symbol alone was before the view became one (#51).
  runAsOneUndoStep(() => { made = makeSectionOnPlan(input); });
  return made;
}

function makeSectionOnPlan(input: SectionOnPlan): string | null {
  const custom = sectionPlaneFromLine(input.plan, input.a, input.b, input.side);
  if (!custom) return null;
  const name = sectionViewName(nextSectionMark(useProjectStore.getState().views));
  const viewId = addProjectView({
    kind: 'section', name, plane: { axis: 'front', offset: custom.distance, flipped: false, custom },
    ...(input.through ? { through: input.through } : {}),
  });
  const mark = sectionMarkOf(useProjectStore.getState().views.find((v) => v.id === viewId)?.name ?? name);
  const current = { textStyle: input.styles?.textStyle ?? 'standard', dimStyle: input.styles?.dimStyle ?? 'standard' };
  editDrafts({
    add: sectionSymbolShapes(input.a, input.b, input.side, mark, input.textHeight, markStyleOf(graphicStandardOf(useProjectStore.getState().graphicStandard))).map((shape, i) => {
      // Each part in the pen the engine draws the section with on the other plans (`sectionPartPen`).
      const params: Record<string, DraftParamValue> = { ...styledParams(input.planViewId, shape, current), ...sectionPartPen(shape, i), sectionOf: viewId };
      return newDraft(input.planViewId, input.layerId, shape, params);
    }),
  });
  return viewId;
}

/**
 * The ends of a proposed cut as its symbol draws them. The proposal reaches `CUT_OVERHANG_M` past the building whatever the
 * scale, 20 mm on a 1:50 plan; the engine's lines on the other plans stop `SECTION_OVERSHOOT_MM` past it, and the sheet keeps room
 * for that (`PLAN_MARK_ROOM_MM`). So each end is drawn in to there, or the "1 / A-301" of two plans side by side meet. Never further out.
 */
function symbolEnds({ a, b }: SectionProposal, scale: number): { a: { x: number; z: number }; b: { x: number; z: number } } {
  const inward = CUT_OVERHANG_M - (SECTION_OVERSHOOT_MM * scale) / 1000;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  if (inward <= 0 || length <= 2 * CUT_OVERHANG_M) return { a, b };
  const d = { x: ((b.x - a.x) / length) * inward, z: ((b.z - a.z) / length) * inward };
  return { a: { x: a.x + d.x, z: a.z + d.z }, b: { x: b.x - d.x, z: b.z - d.z } };
}

/** Make a proposed section on `plan`: the same section the SECTION command would make along its line. */
export function createProposedSection(plan: PlanProjectView, levels: readonly ProjectLevel[], proposal: SectionProposal): string | null {
  const config = viewPlaneConfig(plan, levels, null);
  if (!config) return null;
  const at = (p: { x: number; z: number }): Pt => worldToDrawing(config, { x: p.x, y: config.position, z: p.z });
  // Its symbol goes on the layer the derived section and elevation marks print on (`REFERENCE_LAYER`), not on "0", added to the project once
  // so it can be switched off and edited like any other.
  const s = useProjectStore.getState();
  if (!s.draftLayers.some((l) => l.id === REFERENCE_LAYER.id)) useProjectStore.setState({ draftLayers: [...s.draftLayers, { ...REFERENCE_LAYER }], dirty: true });
  const scale = plan.scale ?? 100;
  const ends = symbolEnds(proposal, scale);
  return createSectionOnPlan({
    planViewId: plan.id, plan: config, a: at(ends.a), b: at(ends.b), side: at(proposal.side), layerId: REFERENCE_LAYER.id,
    textHeight: (SECTION_LETTER_MM * scale) / 1000, through: proposal.label,
  });
}
