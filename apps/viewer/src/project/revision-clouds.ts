/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Hide, show and delete the revision clouds of a sheet, a drawing or the whole set (#970, #971).
 *
 * Hiding uses what already hides a layer in one drawing: the Revisions layer in `ProjectView.hiddenLayers`. Every
 * place that draws, picks or prints reads it (the drawing, the sheet, the PDF, the DXF, the command line's and MCP's
 * set exports through `viewportHiddenLayers`), so a hidden cloud is still in the project and in the saved file, and a
 * new run of WHATCHANGED, which draws on the same layer, stays hidden where the drawing hides it. The layer holds the
 * clouds drawn by hand as well, so hiding hides both; deleting lets the person choose.
 *
 * One undo step each (`runAsOneUndoStep` keeps the changed drawings and the removed clouds together).
 */

import { editDrafts, runAsOneUndoStep } from '@/drafting/draft-store';
import type { DraftEntity } from '@/drafting/types';
import { toggleViewLayers } from './drafting-standards';
import { useProjectStore } from './project-store';
import { REVISIONS_LAYER } from '@/whatchanged/cloud';
import { isAutomaticCloud, REVISION_ID_PARAM } from './revisions';

const CLOUD_LAYER = REVISIONS_LAYER;

/** The drawings (and the sheet itself, whose own shapes count) a change reaches: the whole set, or one sheet's. */
export type CloudScope = { all: true } | { all?: false; viewIds: readonly string[]; sheetId?: string };

export const ALL_CLOUDS: CloudScope = { all: true };

/** The drawings one sheet shows, and the sheet. */
export function sheetCloudScope(sheetId: string): CloudScope {
  const sheet = useProjectStore.getState().sheets.find((s) => s.id === sheetId);
  return { viewIds: [...new Set((sheet?.viewports ?? []).map((v) => v.viewId))], sheetId };
}

/** One drawing. */
export const viewCloudScope = (viewId: string): CloudScope => ({ viewIds: [viewId] });

/** The scope of what is in front: a sheet (when `viewId` names one), else a drawing. */
export function cloudScopeOf(viewId: string): CloudScope {
  return useProjectStore.getState().sheets.some((s) => s.id === viewId) ? sheetCloudScope(viewId) : viewCloudScope(viewId);
}

function viewsOf(scope: CloudScope): string[] {
  return scope.all ? useProjectStore.getState().views.map((v) => v.id) : [...scope.viewIds];
}

/** Whether every drawing in `scope` hides the clouds. A scope with no drawing hides nothing. */
export function cloudsHidden(scope: CloudScope): boolean {
  const { views } = useProjectStore.getState();
  const ids = new Set(viewsOf(scope));
  const inScope = views.filter((v) => ids.has(v.id));
  return inScope.length > 0 && inScope.every((v) => v.hiddenLayers?.includes(CLOUD_LAYER));
}

/** Hide or show the clouds in `scope`, one undo step. The Revisions layer is added when the project has none. */
export function setCloudsHidden(scope: CloudScope, hidden: boolean): void {
  const ids = viewsOf(scope);
  if (ids.length === 0) return;
  runAsOneUndoStep(() => {
    for (const id of ids) toggleViewLayers(id, [CLOUD_LAYER], hidden);
  });
}

/** A cloud drawn by hand: on the Revisions layer, belonging to a revision, not stamped by WHATCHANGED. */
const drawnByHand = (d: DraftEntity): boolean => d.layerId === CLOUD_LAYER && !isAutomaticCloud(d) && typeof d.params[REVISION_ID_PARAM] === 'string';

/** The clouds of `scope`: those WHATCHANGED drew, and with `byHand` those drawn with the revision cloud tool. */
export function cloudsIn(scope: CloudScope, byHand: boolean): DraftEntity[] {
  const { drafts } = useProjectStore.getState();
  const where = scope.all ? null : new Set([...scope.viewIds, ...(scope.sheetId ? [scope.sheetId] : [])]);
  return drafts.filter((d) => (isAutomaticCloud(d) || (byHand && drawnByHand(d))) && (where === null || where.has(d.viewId)));
}

/** Delete the clouds of `scope` as one undo step; how many were deleted. */
export function deleteClouds(scope: CloudScope, byHand: boolean): number {
  const found = cloudsIn(scope, byHand);
  if (found.length > 0) editDrafts({ remove: new Set(found.map((d) => d.id)) });
  return found.length;
}
