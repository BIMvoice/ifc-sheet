/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TAGALL: every door, window and room of the plan in front gets its label in
 * one action (`tagall/plan.ts`), one undo step; a second run adds only what is
 * missing. On a section or an elevation it is the rooms the plane cuts and the
 * doors and windows the view shows (#1028). The two label types it draws with are added to the project's
 * annotation types when they are not there (and used as they stand when the
 * office has changed them).
 */

import { labelTargets } from '@/labels/label-all';
import type { ElementReader } from '@/labels/label-all';
import { labelElementByGlobalId } from '@/labels/label-element';
import { viewOmits } from '@/project/discipline-facts';
import { paperUnitOf } from '@/project/drafting-standards';
import { useProjectStore } from '@/project/project-store';
import { tagAllInputsOf } from '@/tagall/plan';
import { getLocale } from '@/i18n';
import { renderIdGlobalId } from '@/project/element-guid';
import { MARK_TYPE_ID, ROOM_TYPE_ID, TAGALL_TYPES, elementShown, planTagAll, type TagAllInputs, type TagParts } from '@bimvoice/ifcsheet';
import { placeAllStep, placePlanned, type PlannedPlacement } from './place-all';
import type { DraftCommandDef, DraftContext } from './types';
import { currentSheetLocale } from '@/project/units-and-numbers';

/** The types TAGALL draws with, adding any that the project does not have. */
function tagAllTypes() {
  const have = useProjectStore.getState().annotationTypes ?? [];
  const missing = TAGALL_TYPES.filter((t) => !have.some((h) => h.id === t.id));
  if (missing.length) useProjectStore.setState({ annotationTypes: [...have, ...missing.map((t) => structuredClone(t))], dirty: true });
  const all = useProjectStore.getState().annotationTypes ?? [];
  return { mark: all.find((t) => t.id === MARK_TYPE_ID), room: all.find((t) => t.id === ROOM_TYPE_ID) };
}

/**
 * Whether a discipline plan draws an element: the drawing it stores holds every element its plane cuts, and its discipline's
 * filter and hidden categories are applied when it is painted. Undefined on any other view, whose doors and windows are drawn
 * by their symbols and tagged from the cut.
 */
function drawnOnDiscipline(ctx: DraftContext): ((renderId: number, className: string | undefined) => boolean) | undefined {
  const view = ctx.view();
  if (view?.kind !== 'plan' || !view.discipline) return undefined;
  const omits = viewOmits(view);
  return (renderId, className) => !omits?.(renderId, className) && elementShown(view.graphics, renderIdGlobalId(renderId), className);
}

/** TAGALL's inputs on the view `ctx` is on, labels read through `read`; null when the label types are missing. */
export function tagAllInputs(ctx: DraftContext, read: ElementReader, parts?: TagParts): TagAllInputs | null {
  // A section or an elevation tags the rooms its plane cuts (#677) and the doors and windows it shows (#1028): the engine picks them from every element of the drawing.
  const onPlan = ctx.viewKind() === 'plan';
  const types = tagAllTypes();
  if (!types.mark?.label || !types.room?.label) return null;
  const drawn = ctx.viewElements();
  const shows = drawnOnDiscipline(ctx);
  const targets = labelTargets(drawn);
  const rooms = ctx.rooms();
  return tagAllInputsOf({
    onPlan,
    elements: onPlan ? drawn : [],
    ...(onPlan ? {} : { cutElements: drawn.filter((e) => e.cut) }),
    targets: shows ? targets.filter((t) => shows(t.renderId, t.className)) : targets,
    rooms: shows ? rooms.filter((r) => shows(r.renderId, 'IfcSpace')) : rooms,
    existing: ctx.entities(),
    // A door or window with no mark reads on an elevation the number its plan gave it (#1028).
    ...(onPlan ? {} : { setDrafts: useProjectStore.getState().drafts }),
    placement: { viewId: ctx.viewId, layerId: ctx.layerId, textHeight: ctx.settings.textHeight, textStyle: ctx.settings.currentTextStyle, dimStyle: ctx.settings.currentDimStyle, paperUnit: paperUnitOf(ctx.viewId), locale: currentSheetLocale(getLocale()) },
    types: { mark: types.mark, room: types.room },
    read,
    parts,
    crop: ctx.view()?.detail,
    obstacles: onPlan ? ctx.planObstacles() : [],
  });
}

/** TAGALL on the plan `ctx` is on, labels read through `read`; `parts` limits it to some kinds (an annotation preset, #497). */
export function tagAll(ctx: DraftContext, read: ElementReader, parts?: TagParts): void {
  placePlanned(ctx, tagAllPlan(ctx, read, parts));
}

/** What TAGALL would add on the view `ctx` is on, or why it adds nothing there. */
export function tagAllPlan(ctx: DraftContext, read: ElementReader, parts?: TagParts): PlannedPlacement {
  if (ctx.viewKind() === null) return { add: [], messages: [{ key: 'drafting.msg.tagAllPlanOnly' }] };
  const inputs = tagAllInputs(ctx, read, parts);
  if (!inputs) return { add: [], messages: [{ key: 'drafting.msg.tagAllNeedsTypes' }] };
  const { add, messages } = planTagAll(inputs);
  return { add, messages };
}

export const tagAllCommand: DraftCommandDef = {
  id: 'tagall',
  aliases: ['TAGALL', 'TGA'],
  labelKey: 'drafting.cmd.tagAll',
  // The labels are drawn faintly first; Enter or a click places them (`placeAllStep`).
  create: () => ({ prompt: () => ({ key: 'drafting.cmd.tagAll' }), input: () => 'point', basePoint: () => null, onEnter: () => 'done' }),
  start: (ctx) => placeAllStep(ctx, tagAllPlan(ctx, labelElementByGlobalId)),
};
