/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a level of the loaded models holds that a section is worth cutting
 * through: its rooms (IfcSpace, named by LongName, else Name) and its stairs,
 * each as a horizontal footprint in the viewer frame, plus the building's.
 * The input of `proposeSections`.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { IfcDataStore } from '@ifc-lite/parser';
import { IfcTypeEnum, type SpatialNode } from '@ifc-lite/data';
import { iterateEffectiveEntityIds } from '@ifc-lite/mutations';
import { useViewerStore } from '@/store';
import { storeyOfElement } from '@/project/effective-storey';
import { createEntityBoundsLookup, type BoundingBox3D } from '@/utils/viewportUtils';
import { buildingElementIds, farElementLabel, frameEntities, turnedFootprintLookup, withSquareFrame, type ModelExtent } from '@bimvoice/ifcsheet';
import { drawingRotationOf } from './building-rotation';
import type { FarElementFact } from '@bimvoice/ifcsheet/readiness';
import type { AxisBounds } from '@/lib/section/section-distance';
import { PROPOSAL_WALL_TYPES, type Footprint, type ProposalInput, type RoomFootprint } from './section-proposals';
import type { ProjectLevel } from './types';

const footprint = (b: BoundingBox3D): Footprint => ({ min: { x: b.min.x, z: b.min.z }, max: { x: b.max.x, z: b.max.z } });

/** Every IfcSpace under `node`, however deep (spaces may sit in zones or sub-spaces). */
function spacesUnder(node: SpatialNode, out: SpatialNode[] = []): SpatialNode[] {
  for (const child of node.children) {
    if (child.type === IfcTypeEnum.IfcSpace) out.push(child);
    spacesUnder(child, out);
  }
  return out;
}

function findStoreys(node: SpatialNode, wanted: (id: number) => boolean, out: SpatialNode[] = []): SpatialNode[] {
  if (node.type === IfcTypeEnum.IfcBuildingStorey && wanted(node.expressId)) out.push(node);
  for (const child of node.children) findStoreys(child, wanted, out);
  return out;
}

/**
 * The rooms and stairs of `level` across the loaded models, from `meshes`
 * (the federated geometry: ids are express ids plus each model's offset).
 * `null` when there is nothing to span: no bounds yet.
 */
export function proposalInputForLevel(level: ProjectLevel, meshes: MeshData[] | null, bounds: (AxisBounds & Pick<ModelExtent, 'square'>) | null): ProposalInput | null {
  if (!bounds) return null;
  const s = useViewerStore.getState();
  // A turned building is measured in its square frame, so the cuts run along its walls (`ProposalInput.turn`), as the engine's.
  const turn = bounds.square?.turn ?? 0;
  const boxOf = createEntityBoundsLookup(meshes);
  const turned = turn ? turnedFootprintLookup(meshes, turn) : null;
  const boundsOf = (id: number): Footprint | null => {
    if (turned) return turned(id);
    const b = boxOf(id);
    return b ? footprint(b) : null;
  };
  const wanted = new Set(level.storeyGlobalIds);
  const rooms: RoomFootprint[] = [];
  const stairs: Footprint[] = [];
  const walls: Footprint[] = [];
  for (const [modelId, model] of s.models) {
    const store = model.ifcDataStore;
    const hierarchy = store?.spatialHierarchy;
    if (!store || !hierarchy || model.visible === false) continue;
    const offset = model.idOffset ?? 0;
    const storeys = findStoreys(hierarchy.project, (id) => wanted.has(store.entities.getGlobalId(id) ?? ''));
    const storeyIds = new Set(storeys.map((n) => n.expressId));
    for (const storey of storeys) {
      for (const space of spacesUnder(storey)) {
        const b = boundsOf(space.expressId + offset);
        if (b) rooms.push({ id: store.entities.getGlobalId(space.expressId) || `${modelId}#${space.expressId}`, storey: storey.longName || storey.name || undefined, name: space.longName || space.name || `Room ${space.expressId}`, ...b });
      }
    }
    const mv = s.mutationViews.get(modelId) ?? null;
    for (const { expressId } of iterateEffectiveEntityIds(store, mv, ['IFCSTAIR', 'IFCSTAIRFLIGHT'])) {
      const storey = storeyOfElement(modelId, expressId);
      if (storey === null || !storeyIds.has(storey)) continue;
      const b = boundsOf(expressId + offset);
      if (b) stairs.push(b);
    }
    for (const { expressId } of iterateEffectiveEntityIds(store, mv, PROPOSAL_WALL_TYPES)) {
      const storey = storeyOfElement(modelId, expressId);
      if (storey === null || !storeyIds.has(storey)) continue;
      const b = boundsOf(expressId + offset);
      if (b) walls.push(b);
    }
  }
  const sq = turn ? bounds.square : undefined;
  const building: Footprint = sq ? { min: { x: sq.min.x, z: sq.min.y }, max: { x: sq.max.x, z: sq.max.y } } : { min: { x: bounds.min.x, z: bounds.min.z }, max: { x: bounds.max.x, z: bounds.max.z } };
  return { building, rooms, stairs, walls, ...(turn ? { turn } : {}) };
}

/** The building's frame and the small elements it leaves out for lying far from it, named for a message. */
export interface BuildingFraming {
  /** With the building's square frame (`withSquareFrame`), as the engine's `openModel` reads it, when its site turns it. */
  extent: (AxisBounds & Pick<ModelExtent, 'square'>) | null;
  far: FarElementFact[];
  /** The meshes the extent is framed on: the building's elements, without the far ones left out. */
  framed: MeshData[];
}

/**
 * The extent of the building itself: what the storeys of `levels` contain and
 * the parts aggregated under it, and what the site contains on its footprint
 * (`buildingElementIds`, the elements the engine frames and cuts too), without
 * the site, terrain or anything else around it, and without the small
 * stray elements far from it (a survey point, an origin cube: `frameEntities`
 * in `@bimvoice/ifcsheet`, the rule the command line frames by too). The set's
 * scales and the sections' cuts are measured on it; `extent` is `null` when no
 * storey element has geometry yet. With `includeFar` (the project setting
 * "include far-away elements in framing") nothing is left out.
 */
export function buildingFraming(levels: readonly ProjectLevel[], meshes: MeshData[] | null, includeFar = false): BuildingFraming {
  const s = useViewerStore.getState();
  const wanted = new Set(levels.flatMap((l) => l.storeyGlobalIds));
  const ids: number[] = [];
  const owner = new Map<number, { store: IfcDataStore; expressId: number }>();
  for (const model of s.models.values()) {
    const store = model.ifcDataStore;
    const hierarchy = store?.spatialHierarchy;
    if (!store || !hierarchy || model.visible === false) continue;
    const offset = model.idOffset ?? 0;
    // `wanted` is empty until the project has read its levels from the model: then every storey counts, as the levels will (#618).
    // With the meshes, what the site contains on the building's footprint counts too, as the engine's does (#557).
    for (const id of buildingElementIds(store, wanted.size > 0 ? wanted : undefined, { meshes, idOffset: offset })) {
      ids.push(id + offset);
      owner.set(id + offset, { store, expressId: id });
    }
  }
  if (ids.length === 0) return { extent: null, far: [], framed: [] };
  const framing = frameEntities(meshes, ids, { includeFar });
  const far = framing.farElements.map((f) => {
    const at = owner.get(f.key);
    const label = at ? farElementLabel({ name: at.store.entities.getName(at.expressId), type: at.store.entities.getTypeName(at.expressId), globalId: at.store.entities.getGlobalId(at.expressId) }) : `#${f.key}`;
    return { label, distance: f.distance };
  });
  // A plan square to the building is as large as its framed elements' footprint in the turned frame, as the engine measures it.
  const left = new Set(framing.farElements.map((f) => f.key));
  const inBuilding = new Set(ids);
  const framed = (meshes ?? []).filter((m) => inBuilding.has(m.expressId) && !left.has(m.expressId));
  const extent = framing.extent ? withSquareFrame(framing.extent, framed, drawingRotationOf(s.geometryResult)) : null;
  return { extent, far, framed };
}

/** {@link buildingFraming}'s extent. */
export function buildingExtent(levels: readonly ProjectLevel[], meshes: MeshData[] | null, includeFar = false): AxisBounds | null {
  return buildingFraming(levels, meshes, includeFar).extent;
}
