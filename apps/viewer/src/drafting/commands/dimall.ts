/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL: the dimension strings an architect draws around a building, in one
 * action, on the plan in front (`dimall/plan.ts`), and the heights beside a
 * section (`dimall/section-plan.ts`). They are ordinary
 * dimensions, one undo step, and a second run adds only what is missing.
 */

import { detailInputsOf, dimStyleOf, isDetailScale, planDimAll, sectionInputsOf, type DimAllInputs } from '@bimvoice/ifcsheet';
import { draftReader } from '@/dimall/reader';
import { getLocale } from '@/i18n';
import { rectsOf } from '@/labels/label-annotations';
import { renderIdGlobalId } from '@/project/element-guid';
import { paperUnitOf, styleBook } from '@/project/drafting-standards';
import { useProjectStore } from '@/project/project-store';
import { currentSheetLocale } from '@/project/units-and-numbers';
import { freshProjectId } from '@/project/view-defaults';
import { draftsOfView } from '../draft-store';
import { acrossLinesOf, cutLinesOf } from './across-lines';
import { placeAllStep, type PlannedPlacement } from './place-all';
import type { DraftEntity } from '../types';
import type { DraftCommandDef, DraftContext } from './types';

/** DIMALL's complete inputs on the plan `ctx` is on; `placed` is the view's drafts when the caller keeps them (default: the store's). */
export function dimAllInputs(ctx: DraftContext, newId: () => string, placed?: readonly DraftEntity[]): DimAllInputs {
  const book = styleBook();
  const view = ctx.view();
  const kind = ctx.viewKind();
  const reader = draftReader();
  return {
    viewId: ctx.viewId,
    layerId: ctx.layerId,
    placed: placed ?? draftsOfView(ctx.viewId, useProjectStore.getState().drafts),
    parts: ctx.planParts(),
    rooms: ctx.rooms(),
    obstacles: ctx.planObstacles(),
    // On a detail every line is one the cut is dimensioned through; on a plan the dashed ones and the section lines are only kept off where there is space.
    ...(view?.detail ? { lines: ctx.planLines?.() ?? [] } : { lines: (ctx.planLines?.() ?? []).filter((l) => !l.dashed), acrossLines: acrossLinesOf(ctx), cutLines: cutLinesOf(ctx) }),
    newId,
    book,
    paperUnit: paperUnitOf(ctx.viewId),
    locale: currentSheetLocale(getLocale()),
    firstMm: dimStyleOf(book, ctx.settings.currentDimStyle).allOffset,
    settings: { textHeight: ctx.settings.textHeight, textStyle: ctx.settings.currentTextStyle, dimStyle: ctx.settings.currentDimStyle },
    guidOf: renderIdGlobalId,
    reader,
    rectsOf,
    // A detail at a detail scale is dimensioned through what its cut passes through: the crop, and on a section or elevation the floors (`planDetailDimAll`).
    ...(view?.detail && kind ? { detail: detailInputsOf(view.detail, kind, kind === 'plan' ? undefined : (p) => ctx.levelAt(p), useProjectStore.getState().levels, reader.measure.frame) } : {}),
    // A whole section is dimensioned in heights beside the building (`planSectionDimAll`).
    ...(!view?.detail && kind === 'section' ? { section: sectionInputsOf(ctx.planLines?.() ?? [], (p) => ctx.levelAt(p), useProjectStore.getState().levels, reader.measure.frame) } : {}),
  };
}

export const dimAllCommand: DraftCommandDef = {
  id: 'dimall',
  aliases: ['DIMALL', 'DIMA'],
  labelKey: 'drafting.cmd.dimAll',
  // The strings are drawn faintly first; Enter or a click places them (`placeAllStep`).
  create: () => ({ prompt: () => ({ key: 'drafting.cmd.dimAll' }), input: () => 'point', basePoint: () => null, onEnter: () => 'done' }),
  start: (ctx) => placeAllStep(ctx, dimAllPlan(ctx)),
};

/** What DIMALL would do on the view `ctx` is on, or why it does nothing there. */
export function dimAllPlan(ctx: DraftContext): PlannedPlacement {
  const detail = ctx.view()?.detail;
  // A detail at a detail scale (1:50 and finer) is dimensioned through what its cut passes through, a plan, a section or an elevation alike.
  if (detail && ctx.viewKind() !== null && isDetailScale(ctx.view()?.scale)) return planDimAll(dimAllInputs(ctx, () => freshProjectId('draft')));
  if (!detail && ctx.viewKind() === 'section') return planDimAll(dimAllInputs(ctx, () => freshProjectId('draft')));
  if (ctx.viewKind() !== 'plan') return { add: [], messages: [{ key: 'drafting.msg.dimAllPlanOnly' }] };
  // At a larger scale a detail's outline is the crop's edge, not a facade: the strings round a building are not drawn on it.
  if (detail) return { add: [], messages: [{ key: 'drafting.msg.dimAllNotOnDetail' }] };
  return planDimAll(dimAllInputs(ctx, () => freshProjectId('draft')));
}
