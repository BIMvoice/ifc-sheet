/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Add a drawing" on a sheet, for a view that already exists (the storey plan, a side's elevation, a discipline plan).
 * A view hangs on the set once (`withViewHung`), so for one that is already on a sheet nothing was hung and the choice
 * did nothing and said nothing: the original Ground floor could not be put on a new sheet, and people made a copy of it.
 * This says what happened, so the screen can tell the user: where the view went, that it is here already, or which
 * sheets hold it, from where it can be placed on this sheet too, as the list of drawings on the sheet places it.
 */

import { drawingArea, type ModelExtent } from './drawing-set';
import { hangView } from './drawing-set-actions';
import { useProjectStore } from './project-store';
import { addViewport, sheetsShowing } from './sheets';
import type { ProjectSheet } from './types';

export type AddedView =
  /** Hung on the set where its kind belongs: the sheet it went on (step into it when it is not the one in front). */
  | { kind: 'hung'; sheetId: string }
  /** A view of no series (3D) goes on the sheet in front. */
  | { kind: 'placed'; viewportId: string }
  /** It is on the sheet in front already. */
  | { kind: 'here'; viewportId: string }
  /** It is on other sheets, and not on this one. */
  | { kind: 'elsewhere'; sheets: ProjectSheet[] }
  | { kind: 'none' };

/** Place `viewId` in the middle of the drawing area of `sheetId`, at its own scale, else that of the sheet's first drawing, else 1:100. The viewport's id. */
export function placeViewHere(sheetId: string, viewId: string, fixedScale?: number): string | null {
  const { sheets, views } = useProjectStore.getState();
  const sheet = sheets.find((s) => s.id === sheetId);
  const view = views.find((v) => v.id === viewId);
  if (!sheet || !view) return null;
  const area = drawingArea(sheet);
  const scale = fixedScale ?? view.scale ?? sheet.viewports?.[0]?.scale ?? 100;
  return addViewport(sheetId, viewId, { x: area.x + area.w / 2, y: area.y + area.h / 2 }, scale);
}

/** Add the view `viewId` to the set, for a user who is on `sheetId`. */
export function addViewToSheet(sheetId: string, viewId: string, extent: ModelExtent | null): AddedView {
  const { sheets, views } = useProjectStore.getState();
  const view = views.find((v) => v.id === viewId);
  if (!view) return { kind: 'none' };
  // A 3D view (a cut-away axonometric, #97) belongs to no series: it goes on the sheet in front at 1:100, again if it is there already, as it always did.
  if (view.kind === '3d') {
    const viewportId = placeViewHere(sheetId, viewId, 100);
    return viewportId ? { kind: 'placed', viewportId } : { kind: 'none' };
  }
  const showing = sheetsShowing(viewId, sheets);
  const here = showing.find((s) => s.id === sheetId)?.viewports?.find((vp) => vp.viewId === viewId);
  if (here) return { kind: 'here', viewportId: here.id };
  if (showing.length > 0) return { kind: 'elsewhere', sheets: showing };
  const landed = extent ? hangView(viewId, extent) : null;
  if (landed) return { kind: 'hung', sheetId: landed };
  return { kind: 'none' };
}
