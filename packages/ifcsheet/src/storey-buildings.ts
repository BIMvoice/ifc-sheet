/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The building each storey stands in (`StoreyInput.building`), what the model says first about which storeys can be one level
 * (`levelsFromStoreys`): the IfcBuilding above it in the file, and that building's footprint, which tells whether the buildings of
 * two files are one building (the architecture and the structure model of it) or two. The viewer's level list
 * (`project/model-levels.ts`) and the headless engine's (`model.ts`) both read it here, so the app and the command line make
 * the same levels of the same models.
 *
 * The footprint is the plan box (x and z of the Y-up drawing frame) of the meshes of the elements the building's storeys contain,
 * the elements a drawing set is framed on (`buildingElementIds`), framed by the rule the set is (`frameElements`), so a survey
 * point far from the building does not make it overlap its neighbour.
 */

import { IfcTypeEnum, type SpatialNode } from '@ifc-lite/data';
import type { MeshData } from '@ifc-lite/geometry';
import type { IfcDataStore } from '@ifc-lite/parser';
import { buildingElementIds } from './building-ids.js';
import { keyOfBuilding } from './building-groups.js';
import { createEntityBoundsLookup } from './entity-bounds.js';
import { frameElements } from './framing.js';
import type { Footprint } from './section-proposals.js';
import type { StoreyBuilding } from './view-defaults.js';

/** The meshes a model is drawn with, their ids its express ids plus `idOffset` (a federated viewer model's, `FederatedModel.idOffset`). */
export interface BuildingMeshes {
  meshes: MeshData[] | null;
  idOffset?: number;
}

/**
 * The building of each storey of `store`'s spatial tree, by the storey's express id: the nearest IfcBuilding above it, in the
 * file `model` names (any key the caller tells its files apart by), with its LongName, else its Name, and, given the model's
 * `geometry`, its footprint. A storey under no building is left out, and so is a footprint when none of its elements has a mesh.
 */
export function storeyBuildings(store: IfcDataStore, model: string, geometry?: BuildingMeshes): Map<number, StoreyBuilding> {
  const out = new Map<number, StoreyBuilding>();
  const storeysOf = storeysByBuilding(store.spatialHierarchy?.project);
  const meshes = geometry?.meshes ?? null;
  // One index of the meshes for every building of the file.
  const boundsOf = meshes && meshes.length > 0 ? createEntityBoundsLookup(meshes, Number.MAX_SAFE_INTEGER) : null;
  for (const [node, storeys] of storeysOf) {
    const name = node.longName?.trim() || node.name.trim() || undefined;
    const footprint = boundsOf ? footprintOf(store, storeys, boundsOf, geometry?.idOffset ?? 0) : undefined;
    const building: StoreyBuilding = { model, id: node.expressId, ...(name ? { name } : {}), ...(footprint ? { footprint } : {}) };
    for (const storey of storeys) out.set(storey, building);
  }
  return out;
}

/**
 * Which building each storey of a file stands in, by the storey's express id, as the key a level carries (`keyOfBuilding`,
 * `ProjectLevel.buildingKey`): for a reading of the live storeys that only needs to know which floors are one building's, the next
 * floor a plan cut keeps under (`defaultPlanCutHeight`), in the app's plan pane and Section bar. `model` names the file in the key,
 * for a list that holds the storeys of several. Empty for a file of one building: its storeys go with every other storey, as a
 * building of another file may be the same building, which only footprints tell (`buildingGroups`).
 */
export function storeyBuildingKeys(store: { spatialHierarchy?: { project?: SpatialNode } | null } | null | undefined, model = ''): Map<number, string> {
  const out = new Map<number, string>();
  const storeysOf = storeysByBuilding(store?.spatialHierarchy?.project);
  if (storeysOf.size < 2) return out;
  for (const [node, storeys] of storeysOf) {
    const key = keyOfBuilding({ model, id: node.expressId });
    for (const storey of storeys) out.set(storey, key);
  }
  return out;
}

/** The storeys of each IfcBuilding under `project`, by the building's node: each storey under the nearest IfcBuilding above it. */
function storeysByBuilding(project: SpatialNode | undefined): Map<SpatialNode, number[]> {
  const storeysOf = new Map<SpatialNode, number[]>();
  if (!project) return storeysOf;
  const seen = new Set<SpatialNode>();
  const stack: { node: SpatialNode; building: SpatialNode | undefined }[] = [{ node: project, building: undefined }];
  for (let next = stack.pop(); next; next = stack.pop()) {
    const { node } = next;
    // The tree is built with one parent per node; a node met twice is skipped all the same.
    if (seen.has(node)) continue;
    seen.add(node);
    const building = node.type === IfcTypeEnum.IfcBuilding ? node : next.building;
    if (node.type === IfcTypeEnum.IfcBuildingStorey && building) storeysOf.set(building, [...(storeysOf.get(building) ?? []), node.expressId]);
    for (const child of node.children) stack.push({ node: child, building });
  }
  return storeysOf;
}

/** The plan box of what `storeys` contain, framed as the set is; undefined when none of it has a mesh or a storey has no GlobalId to find it by. */
function footprintOf(store: IfcDataStore, storeys: readonly number[], boundsOf: ReturnType<typeof createEntityBoundsLookup>, idOffset: number): Footprint | undefined {
  const globalIds = storeys.map((id) => store.entities.getGlobalId(id));
  if (globalIds.some((g) => !g)) return undefined;
  const elements = buildingElementIds(store, new Set(globalIds)).flatMap((id) => {
    const box = boundsOf(id + idOffset);
    return box ? [{ key: id, box }] : [];
  });
  const extent = frameElements(elements).extent;
  return extent ? { min: { x: extent.min.x, z: extent.min.z }, max: { x: extent.max.x, z: extent.max.z } } : undefined;
}
