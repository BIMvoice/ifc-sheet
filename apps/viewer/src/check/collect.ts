/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The project as the checks read it: the stores' views, sheets and drafts, and what a drawn plan shows. */

import { labelTargets } from '@/labels/label-all';
import { elementShown, viewElements } from '@bimvoice/ifcsheet';
import { viewOmits } from '@/project/discipline-facts';
import { elementByGlobalId } from '@/project/element-label';
import { useProjectStore } from '@/project/project-store';
import { snapshotElements } from '@/whatchanged/snapshot';
import { effectiveTitleBlock } from '@/project/title-block-model';
import { useViewerStore } from '@/store';
import { scheduleData } from '@/joinery/schedule-data';
import { useViewDrawings } from '@/project/view-drawings';
import { roomsOfPlan } from '@bimvoice/ifcsheet';
import { renderIdGlobalId } from '@/project/element-guid';
import { currentDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { checkSet } from './findings';
import type { ProjectView } from '@/project/types';
import type { CheckInput, Finding, PlanElement } from './types';

type Shown = (renderId: number, guid: string | null, className: string | undefined) => boolean;

/** Whether a view shows an element of its stored drawing: a discipline plan leaves out what its filter and its hidden categories do. */
function shownBy(view: ProjectView): Shown {
  const omits = view.kind === 'plan' && view.discipline ? viewOmits(view) : undefined;
  return (renderId, guid, className) => !omits || (!omits(renderId, className) && elementShown(view.graphics, guid, className));
}

/** Whether a plan shows a wall to dimension; true for any but a drawn discipline plan, which may show none (a structural plan shows the load-bearing ones). */
function hasWallsToDimension(viewId: string): boolean {
  const view = useProjectStore.getState().views.find((v) => v.id === viewId);
  const entry = useViewDrawings.getState().byView[viewId];
  if (view?.kind !== 'plan' || !view.discipline || entry?.status !== 'ready' || !entry.drawing) return true;
  const shown = shownBy(view);
  return entry.drawing.cutPolygons.some((p) => /^ifc(curtain)?wall(?!type)/i.test(p.ifcType) && shown(p.entityId, renderIdGlobalId(p.entityId), p.ifcType));
}

/**
 * The doors, windows and rooms a plan shows; null while the plan has no drawing (it has not been opened). The stored drawing holds
 * every element the plane cuts or sees: a discipline plan leaves out what its filter and its hidden categories do when it is painted,
 * so they are left out here too (a structural plan is not asked for a tag on a door it does not draw).
 */
function planElements(viewId: string): PlanElement[] | null {
  const { views, levels } = useProjectStore.getState();
  const view = views.find((v) => v.id === viewId);
  const entry = useViewDrawings.getState().byView[viewId];
  if (!view || view.kind !== 'plan' || entry?.status !== 'ready' || !entry.drawing) return null;
  const shown = shownBy(view);
  const openings = labelTargets(viewElements(entry.drawing)).filter((t) => /^ifc(door|window)/i.test(t.className) && shown(t.renderId, t.guid, t.className)).map((t) => ({ guid: t.guid, className: t.className }));
  // The rooms TAGALL would label, read the way it reads them.
  const rooms = roomsOfPlan(view, levels, currentDrawingRuntime().geometryResult, renderIdGlobalId).filter((r) => shown(r.renderId, r.guid, 'IfcSpace')).map((r) => ({ guid: r.guid, className: 'IfcSpace' }));
  return [...openings, ...rooms];
}

/** The lines of a view's generated drawing (whole, before hiding), by GlobalId; null while the view has no drawing. */
function modelLines(viewId: string): { globalId: string; line: { start: { x: number; y: number }; end: { x: number; y: number } } }[] | null {
  const entry = useViewDrawings.getState().byView[viewId];
  if (entry?.status !== 'ready' || !entry.drawing) return null;
  return entry.drawing.lines.flatMap((l) => { const globalId = renderIdGlobalId(l.entityId); return globalId ? [{ globalId, line: l.line }] : []; });
}

/** What the recorded model state (the reference WHATCHANGED compares with) knew of an element: its name and class. */
function lastKnown(guid: string): { name?: string; className?: string } | undefined {
  const state = useProjectStore.getState().modelState;
  if (!state) return undefined;
  try {
    const e = snapshotElements(state).find((x) => x.k === guid);
    return e ? { ...(e.n ? { name: e.n } : {}), className: e.t.replace(/^Ifc/i, '') } : undefined;
  } catch {
    return undefined;
  }
}

/** Whether any model has data to look an element up in: before that every GlobalId is unknown, and none of them is gone (a typed cell value must not be called orphaned then). */
const modelsLoaded = (): boolean => [...useViewerStore.getState().models.values()].some((m) => m.ifcDataStore);

export function collectInput(): CheckInput {
  const { views, sheets, drafts, name, schedules, joineryOverrides } = useProjectStore.getState();
  const titleBlock = effectiveTitleBlock();
  return { views, sheets, drafts, schedules: modelsLoaded() ? schedules ?? [] : [], ...(modelsLoaded() && joineryOverrides?.length ? { joinery: { overrides: joineryOverrides, entries: scheduleData('all').entries } } : {}), titleBlock, projectName: name, planElements, hasWallsToDimension, modelLines, elementExists: (guid) => elementByGlobalId(guid) !== null, lastKnown };
}

/** What is missing from the project as it stands. */
export const currentFindings = (): Finding[] => checkSet(collectInput());
