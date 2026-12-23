/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A model's EFFECTIVE building storeys — the parsed ones that were not
 * deleted, plus the ones created in this session — and adding / removing
 * levels through the model's undoable edit path.
 *
 * The parsed spatial hierarchy is never rebuilt for overlay edits, so new
 * storeys are read from the mutation view (they vanish on undo, come back
 * on redo); their `Elevation` is in the file's length unit and converted
 * back to metres.
 */

import { addStoreyToStore, fromNativeLength, resolveSpatialAnchor } from '@ifc-lite/create';
import type { IfcDataStore } from '@ifc-lite/parser';
import type { GeometryResult } from '@ifc-lite/geometry';
import { storeyBuildings } from '@bimvoice/ifcsheet';
import { useViewerStore } from '@/store';
import type { FederatedModel } from '@/store/types';
import { modelEditTarget, recordModellingEdit } from '@/store/slices/mutation-modelling-records';
import { ensureStoreyPlacement } from '@/store/slices/storeyPlacement';
import { mutationDenial } from '@/store/mutation-permission';
import type { StoreyBuilding, StoreyInput } from './view-defaults';
import { resolveStoreyOriginMeters } from '@/lib/geo/storey-elevation';
import { dxfElevationRenderY } from '@/hooks/dxfUnderlayMath';

export interface ModelLevel extends StoreyInput {
  expressId: number;
  /** Created in this session (an overlay entity), not parsed from the file. */
  created: boolean;
}

const unitScaleCache = new WeakMap<IfcDataStore, number>();

function lengthUnitScale(ds: IfcDataStore, referenceStorey: number | undefined): number {
  const cached = unitScaleCache.get(ds);
  if (cached !== undefined) return cached;
  // The parse already read the unit (or the format defines it, as IFCX does): asking the anchor again
  // would re-derive it from an IfcProject and a geometric context a model without STEP records cannot have.
  if (ds.lengthUnitScale !== undefined) return ds.lengthUnitScale;
  if (referenceStorey === undefined) return 1;
  try {
    const scale = resolveSpatialAnchor(ds, referenceStorey).lengthUnitScale ?? 1;
    unitScaleCache.set(ds, scale);
    return scale;
  } catch (err) {
    console.warn('[project] could not resolve the model length unit; assuming metres', err);
    return 1;
  }
}

/**
 * A storey's floor in the frame its model's meshes are drawn in (#96): the Z of its placement through every
 * PlacementRelTo hop, less the RTC offset and origin shift that frame subtracts (`dxfElevationRenderY`, the
 * canonical `renderY = ifcZ - originShift.y - rtc.z`). `Elevation` alone is not that height: a model whose
 * real elevation sits in its site or storey placement is meshed RTC-shifted by it, and a federation moves
 * every model onto one shared anchor (`convergeFederationRtcFrame`), which updates `coordinateInfo` here.
 */
function floorOf(ds: IfcDataStore, storeyId: number, frame: Parameters<typeof dxfElevationRenderY>[0]): { floorY?: number; floorZ?: number } {
  if (!frame) return {};
  const origin = resolveStoreyOriginMeters(ds, storeyId);
  // `floorZ`, the placement's Z itself, is the floor as a height of the model; a level mark reads it less the project's ±0.00 (`levelMarkFloor`).
  return origin && Number.isFinite(origin.z) ? { floorY: dxfElevationRenderY(frame, origin.z), floorZ: origin.z } : {};
}

/**
 * The buildings of a model with their footprints, by the geometry they were measured on. A batch of meshes makes a new
 * `GeometryResult`, but a federation moves a model onto its shared anchor in place (`convergeFederationRtcFrame`): the frame
 * and the mesh count are kept with them, and a change in either measures them again.
 */
const footprintCache = new WeakMap<GeometryResult, { frame: string; meshes: number; buildings: Map<number, StoreyBuilding> }>();

/**
 * The building each storey of `model` stands in (`storeyBuildings`, as the engine reads it). Its footprint only tells the
 * buildings of two files apart, so it is measured on the meshes only when asked (`footprints`), once the model's meshes are
 * all in (a model still streaming has none yet, and its buildings are matched as a model without meshes is), and once per geometry.
 */
function buildingsOf(model: FederatedModel, ds: IfcDataStore, footprints: boolean): Map<number, StoreyBuilding> {
  const geometry = model.geometryResult;
  const allIn = !model.loadState || model.loadState === 'complete';
  if (!footprints || !geometry || !allIn) return storeyBuildings(ds, model.id);
  const frame = JSON.stringify(geometry.coordinateInfo);
  const cached = footprintCache.get(geometry);
  if (cached && cached.frame === frame && cached.meshes === geometry.meshes.length) return cached.buildings;
  const buildings = storeyBuildings(ds, model.id, { meshes: geometry.meshes, idOffset: model.idOffset ?? 0 });
  footprintCache.set(geometry, { frame, meshes: geometry.meshes.length, buildings });
  return buildings;
}

/**
 * Every effective storey of a loaded model, unsorted, each with the building it stands in; with `footprints`, that building's
 * footprint on the model's meshes, which the level list needs when two models or more are loaded (`loadedModels`).
 */
export function modelLevels(modelId: string, options: { footprints?: boolean } = {}): ModelLevel[] {
  const state = useViewerStore.getState();
  const model = state.models.get(modelId);
  const ds = model?.ifcDataStore;
  const hierarchy = ds?.spatialHierarchy;
  if (!model || !ds || !hierarchy) return [];
  const view = state.mutationViews.get(modelId);
  const frame = model.geometryResult?.coordinateInfo;
  // Which storeys can be one level, and what two buildings' levels of one name are named by (`levelsFromStoreys`), as the engine's.
  const buildings = buildingsOf(model, ds, options.footprints === true);
  const levels: ModelLevel[] = [];
  for (const id of hierarchy.byStorey.keys()) {
    if (view?.isDeleted(id)) continue;
    const renamed = view?.getAttributeMutationsForEntity(id).find((m) => m.name === 'Name')?.value;
    const building = buildings.get(id);
    levels.push({
      expressId: id,
      name: (typeof renamed === 'string' && renamed) || ds.entities.getName(id) || `Storey #${id}`,
      elevation: hierarchy.storeyElevations.get(id) ?? 0,
      globalId: ds.entities.getGlobalId(id) || undefined,
      ...floorOf(ds, id, frame),
      ...(building !== undefined ? { building } : {}),
      created: false,
    });
  }
  if (!view) return levels;
  const scale = lengthUnitScale(ds, levels[0]?.expressId);
  for (const entity of view.getNewEntities()) {
    if (entity.type.toUpperCase() !== 'IFCBUILDINGSTOREY' || view.isDeleted(entity.expressId)) continue;
    // Later edits of a created entity are positional overrides on top of its authored attributes.
    const overrides = view.getPositionalMutationsForEntity(entity.expressId);
    const at = (i: number) => (overrides?.has(i) ? overrides.get(i) : entity.attributes[i]);
    const [globalId, name, elevation] = [at(0), at(2), at(9)];
    levels.push({
      expressId: entity.expressId,
      name: typeof name === 'string' && name ? name : `Storey #${entity.expressId}`,
      elevation: typeof elevation === 'number' ? fromNativeLength({ lengthUnitScale: scale }, elevation) : 0,
      globalId: typeof globalId === 'string' ? globalId : undefined,
      created: true,
    });
  }
  return levels;
}

export type LevelEditResult = { ok: true; storeyId: number; globalId?: string } | { ok: false; error: string };

/** Add a storey at `elevation` metres to a model, framed like its nearest existing storey. One undo step. */
export function addModelLevel(modelId: string, name: string, elevation: number): LevelEditResult {
  const state = useViewerStore.getState();
  const denial = mutationDenial(state, modelId);
  if (denial) return { ok: false, error: denial };
  const target = modelEditTarget(state, modelId);
  if (!target) return { ok: false, error: `No model loaded for id "${modelId}"` };
  const existing = modelLevels(modelId);
  if (existing.length === 0) return { ok: false, error: 'The model has no storey to frame a new one on.' };
  const reference = existing.reduce((best, l) => (Math.abs(l.elevation - elevation) < Math.abs(best.elevation - elevation) ? l : best));
  try {
    const made = recordModellingEdit(useViewerStore, modelId, (_methods, draft) => {
      ensureStoreyPlacement(target.dataStore, draft, reference.expressId);
      const anchor = resolveSpatialAnchor(target.dataStore, reference.expressId, draft.getMutationView());
      return addStoreyToStore(target.dataStore, draft, anchor, { Name: name, Elevation: elevation });
    });
    return { ok: true, storeyId: made.storeyId, globalId: made.globalId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Rename a storey (its IFC `Name`). One undo step. */
export function renameModelLevel(modelId: string, storeyId: number, name: string): LevelEditResult {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: 'A level needs a name.' };
  const state = useViewerStore.getState();
  const denial = mutationDenial(state, modelId);
  if (denial) return { ok: false, error: denial };
  if (!modelEditTarget(state, modelId)) return { ok: false, error: `No model loaded for id "${modelId}"` };
  try {
    recordModellingEdit(useViewerStore, modelId, (_methods, draft) => {
      if (draft.getNewEntity(storeyId)) draft.setPositionalAttribute(storeyId, 2, trimmed);
      else draft.setAttribute(storeyId, 'Name', trimmed);
    });
    return { ok: true, storeyId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Remove a storey created in this session, if nothing was placed on it. One undo step. */
export function removeModelLevel(modelId: string, storeyId: number): LevelEditResult {
  const state = useViewerStore.getState();
  const level = modelLevels(modelId).find((l) => l.expressId === storeyId);
  if (!level) return { ok: false, error: 'No such storey.' };
  if (!level.created) return { ok: false, error: 'Only levels added in this session can be deleted for now.' };
  const target = modelEditTarget(state, modelId);
  if (!target) return { ok: false, error: `No model loaded for id "${modelId}"` };
  const hosted = state.models.get(modelId)?.ifcDataStore?.spatialHierarchy?.byStorey.get(storeyId) ?? [];
  if (hosted.length > 0) return { ok: false, error: 'This level still holds elements; move or delete them first.' };
  try {
    recordModellingEdit(useViewerStore, modelId, (_methods, draft) => {
      const view = draft.getMutationView();
      for (const entity of view.getNewEntities()) {
        if (entity.type.toUpperCase() !== 'IFCRELAGGREGATES') continue;
        const related = entity.attributes[5];
        if (Array.isArray(related) && related.length === 1 && related[0] === `#${storeyId}`) draft.removeEntity(entity.expressId);
      }
      draft.removeEntity(storeyId);
    });
    return { ok: true, storeyId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
