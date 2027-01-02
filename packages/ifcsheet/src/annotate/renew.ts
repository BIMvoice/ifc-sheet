/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A saved project printed on a newer version of its model: the dimensions DIMALL placed are measured again where the building under
 * them has changed (`renewDimAll`), so no sheet prints the length a wall had before. What `ifcsheet build`, `check-drawings` and the
 * MCP export call before they draw a project's sheets; the app does the same when the new version is loaded.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { DefaultSet } from '../default-set.js';
import { isDimAll } from '../dimall/apply.js';
import { asDimAllPlaced, renewDimAll } from '../dimall/renew.js';
import type { DraftEntity } from '../draft-types.js';
import { freshProjectId } from '../ids.js';
import type { OpenedModel } from '../model.js';
import { storeyFloorsOf } from '../plan-projection.js';
import type { SheetAnnotations } from '../sheet-annotations.js';
import { generateViewDrawings, siteMeshesOf, terrainMeshesOf } from '../view-drawings.js';
import { annotatableViews, drawingToAnnotate, readersOf } from './headless.js';

/** A view whose dimensions were measured again: how many were out of date, and how many stand in their place. */
export interface RenewedView {
  name: string;
  removed: number;
  added: number;
  /** The dimensions on it that are the person's (drawn, moved or typed over by hand): nothing says whether they still match. */
  byHand: number;
}

/** What a build says of a view measured again. */
export const renewedNote = (v: RenewedView): string =>
  `${v.name}: ${v.removed} automatic dimension${v.removed === 1 ? '' : 's'} no longer matched the model; ${v.added} measured on it now ${v.added === 1 ? 'takes' : 'take'} their place.`
  + (v.byHand > 0 ? ` ${v.byHand} dimension${v.byHand === 1 ? '' : 's'} drawn, moved or typed over by hand ${v.byHand === 1 ? 'was' : 'were'} not checked.` : '');

/**
 * `annotations` with DIMALL's dimensions measured on `model` as it is now. `models` is how many models the project is drawn from: the
 * walls of a second one are not in `model`, so a project of several is left as it is.
 */
export async function withDimensionsOf(model: OpenedModel, set: Pick<DefaultSet, 'document' | 'levels'>, annotations: SheetAnnotations | undefined, models = 1): Promise<{ annotations: SheetAnnotations | undefined; renewed: RenewedView[] }> {
  const same = { annotations, renewed: [] };
  if (!annotations || models > 1 || !model.extent) return same;
  const dimensioned = new Set(annotations.drafts.filter(isDimAll).map((d) => d.viewId));
  const { all, views } = annotatableViews(set.document, dimensioned);
  if (views.length === 0) return same;
  const wholes = new Map<string, Drawing2D>();
  const drawings = await generateViewDrawings(all, model.buildingMeshes, set.levels, model.extent, undefined, undefined, storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy), terrainMeshesOf(model.meshes, model.dataStore), model.dataStore, undefined, siteMeshesOf(model.meshes), undefined, (view, whole) => wholes.set(view.id, whole));
  const readers = readersOf(model, set, annotations.drafts, undefined, undefined, undefined, wholes);
  const renewed: RenewedView[] = [], gone = new Set<string>(), added: DraftEntity[] = [];
  for (const view of views) {
    const drawing = drawingToAnnotate(view.id, all, drawings, wholes);
    if (!drawing) continue;
    const { remove, add } = renewDimAll(readers.dimall({ view, drawing, placed: readers.draftsOf(view), newId: () => freshProjectId('draft'), locale: annotations.locale }));
    if (remove.length === 0) continue;
    for (const id of remove) gone.add(id);
    added.push(...add);
    renewed.push({ name: view.name, removed: remove.length, added: add.length, byHand: annotations.drafts.filter((d) => d.viewId === view.id && d.shape.type === 'dimension' && !(isDimAll(d) && asDimAllPlaced(d))).length });
  }
  return renewed.length === 0 ? same : { annotations: { ...annotations, drafts: [...annotations.drafts.filter((d) => !gone.has(d.id)), ...added] }, renewed };
}
