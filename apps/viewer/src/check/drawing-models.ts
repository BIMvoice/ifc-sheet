/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The models the drawing check reads from the app's stores (#994): the one model open, or every model shown when several are
 * open, as the app draws its views from them. Of several, one is the host (the project's host model, `model-styles.ts`): the
 * engine reads the title block, the north and the schedules from it, and cuts the views from them all.
 *
 * The engine opens each model by itself, so it is handed each model's meshes under that model's own express ids. A model the
 * federation moved onto its id space has meshes that carry global ids; they are brought home through the store's own resolver
 * (`resolveGlobalIdInModel`), and the model's `idOffset` is handed on so the engine's joined drawing carries the app's ids again.
 *
 * The app draws a plan of one model loaded scoped to the storey it cuts, and a plan of several loaded unscoped, whether the others
 * are shown or hidden (`useDrawingGeneration`). So with more than one model loaded the engine is handed the models shown joined,
 * even one alone, and its plans are the app's.
 */

import type { GeometryResult, MeshData } from '@ifc-lite/geometry';
import type { IfcDataStore } from '@ifc-lite/parser';
import type { ModelPart } from '@bimvoice/ifcsheet/drawing-check-run';
import { loadedModelKeys, modelDrawings } from '@/project/model-styles';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';

/** One model the check reads: its parsed store, its geometry as the app holds it, and where the federation put its ids. */
export interface CheckModel {
  /** Its id in the app's models (empty for a model held outside them). */
  id: string;
  name: string;
  ds: IfcDataStore;
  geometry: GeometryResult;
  idOffset: number;
}

export interface CheckModels {
  host: CheckModel;
  /** The other models shown with the host, in the order they were loaded; empty for one model shown. */
  linked: CheckModel[];
  /** More than one model is loaded, shown or hidden: the app then scopes no plan to one model's storeys, and the check draws them joined. */
  several: boolean;
}

/** Why there is no model to read: none is open, or several are and every one is hidden. */
export interface NoCheckModels { refused: 'noModel' | 'allHidden' }

type Run = typeof import('@bimvoice/ifcsheet/drawing-check-run');

/** The models the check reads now, or why there are none. */
export function checkModels(): CheckModels | NoCheckModels {
  const state = useViewerStore.getState();
  const loaded: (CheckModel & { key: string; visible: boolean })[] = [];
  for (const m of state.models.values()) {
    if (m.ifcDataStore && m.geometryResult) loaded.push({ id: m.id, name: m.name, ds: m.ifcDataStore, geometry: m.geometryResult, idOffset: m.idOffset ?? 0, key: m.sourceContentHash ?? m.name, visible: m.visible !== false });
  }
  // One model is read whether it is shown or not, as it always was; of several, the ones the views show.
  const read = loaded.length > 1 ? loaded.filter((m) => m.visible) : loaded;
  if (read.length > 0) {
    const roles = read.length > 1 ? modelDrawings(useProjectStore.getState().models, loadedModelKeys(state.models)) : null;
    const host = read.find((m) => roles?.get(m.key)?.role === 'host') ?? read[0];
    return { host: plain(host), linked: read.filter((m) => m !== host).map(plain), several: state.models.size > 1 };
  }
  // Several open and every one hidden: the views show nothing, and the check has nothing to draw them from.
  if (loaded.length > 0) return { refused: 'allHidden' };
  // A model held outside the models map has no record to name it: the file the last load read is its file, as the command line names a model.
  if (state.models.size === 0 && state.ifcDataStore && state.geometryResult) {
    return { host: { id: '', name: state.loadingFileName ?? '', ds: state.ifcDataStore, geometry: state.geometryResult, idOffset: 0 }, linked: [], several: false };
  }
  return { refused: 'noModel' };
}

const plain = ({ id, name, ds, geometry, idOffset }: CheckModel): CheckModel => ({ id, name, ds, geometry, idOffset });

const sameModel = (a: CheckModel, b: CheckModel): boolean => a.ds === b.ds && a.geometry === b.geometry && a.idOffset === b.idOffset;

/** Whether two readings are of the same models: the same stores and geometry, the same host, the linked ones in the same order, as many loaded. */
export function sameModels(a: CheckModels, b: CheckModels): boolean {
  return a.several === b.several && sameModel(a.host, b.host) && a.linked.length === b.linked.length && a.linked.every((m, i) => sameModel(m, b.linked[i]));
}

/** The names of the models read, the host first. */
export const modelNames = (models: CheckModels): string[] => [models.host, ...models.linked].map((m) => m.name);

/**
 * A model's meshes under its own express ids. A model at offset 0 holds them so already (the same array); another's are copies,
 * every id a mesh carries (the element, its texture, its representation item, its material: what `applyFederationOffsetToMesh`
 * moved) resolved back through the store. A mesh whose element the model does not own is left out.
 */
export function ownMeshes(model: CheckModel): MeshData[] {
  if (model.idOffset === 0) return model.geometry.meshes;
  const { resolveGlobalIdInModel } = useViewerStore.getState();
  const home = (id: number): number | undefined => resolveGlobalIdInModel(model.id, id)?.expressId;
  const out: MeshData[] = [];
  for (const mesh of model.geometry.meshes) {
    const expressId = home(mesh.expressId);
    if (expressId === undefined) continue;
    const copy: MeshData = { ...mesh, expressId };
    if (mesh.textureRef) copy.textureRef = { ...mesh.textureRef, textureId: home(mesh.textureRef.textureId) ?? mesh.textureRef.textureId };
    if (typeof mesh.geometryItemId === 'number') copy.geometryItemId = home(mesh.geometryItemId);
    if (typeof mesh.materialId === 'number') copy.materialId = home(mesh.materialId);
    out.push(copy);
  }
  return out;
}

/**
 * What `drawProjectForCheck` takes of the models: the host opened by itself, and with several models loaded the others shown and the
 * offsets their ids carry (`linked`, empty when the others are hidden: the host is still drawn as one of several, as the app draws it).
 */
export function openedForCheck(models: CheckModels, includeFarElements: boolean, modelOfStores: Run['modelOfStores']): { model: ModelPart['model']; modelName: string; idOffset?: number; linked?: ModelPart[] } {
  const open = (m: CheckModel): ModelPart['model'] => modelOfStores(m.ds, ownMeshes(m), m.geometry.coordinateInfo, { includeFarElements, ...(m.name ? { fileName: m.name } : {}) });
  const model = open(models.host);
  if (!models.several && models.linked.length === 0) return { model, modelName: models.host.name };
  return { model, modelName: models.host.name, idOffset: models.host.idOffset, linked: models.linked.map((m) => ({ model: open(m), name: m.name, idOffset: m.idOffset })) };
}
