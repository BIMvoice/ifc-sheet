/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Several models opened together, as one to draw (#994): an architecture model with its structure model, as the app shows them in
 * one view. Each model keeps its own parsed store and its own express ids (a `ModelPart`); what is drawn from them all is one mesh
 * list, in which every id of a model is moved by that model's `idOffset` so no two models share one. That is the id space the app's
 * federation draws in, and the app hands over its own offsets, so a drawing made here carries the ids the app's drawing carries.
 *
 * The rule for every reader: a mesh or a drawing of the joined model carries JOINED ids, and a parsed store knows only its own.
 * `partOfId` finds the model a joined id belongs to and `homeId` the id that model's store knows it by. `whole.dataStore` is the
 * host's store (the title block, the north and the project's name are read from the host), never the place to look a joined id up.
 *
 * The models must be meshed in one frame: the app's are (it moves every model it loads onto the frame of the first).
 */

import { isSiteType } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { totalYupOffset } from '@ifc-lite/geometry/world-frame';
import { buildingRotationOf } from './building-axis.js';
import { isTerrainMesh } from './contours.js';
import { farElementLabel } from './framing.js';
import { boxOfMeshes, mainBodyFrame } from './main-body.js';
import type { FarElementInfo, OpenedModel } from './model.js';
import { buildingFrameOf } from './model-framing.js';
import { predefinedTypeReader } from './terrain.js';

/** One of the models drawn together: opened by itself (`openModel`, `modelOfStores`), its meshes carrying its own express ids. */
export interface ModelPart {
  model: OpenedModel;
  /** The model's file name: what tells an architecture model from a structure one when its content does not (`modelDisciplineOf`). */
  name: string;
  /** What is added to the model's express ids in the joined drawing. Every model's ids, moved by its offset, must lie apart from every other model's. */
  idOffset: number;
}

export interface JoinedModels {
  /**
   * The models as one: every model's storeys, every model's meshes under joined ids, and the extent framed on all of them. Its
   * `dataStore`, `coordinateInfo`, `projectName` and `proposalInput` are the host's.
   */
  whole: OpenedModel;
  /** The models, by `idOffset` ascending (the order the app loaded them in). */
  parts: readonly ModelPart[];
  /** The host among `parts`. */
  host: ModelPart;
  /** The terrain among `whole.meshes` (`isTerrainMesh`, each mesh read in its own model). */
  terrain: MeshData[];
  /**
   * The site's own geometry a plan is cut from beside the building (`siteMeshesOf`): every model's, as the app's plan cuts every
   * open model's IfcSite, but the same ground carried twice (`sameGround`: two models of one project both exporting it) only once.
   */
  site: MeshData[];
}

/**
 * `mesh` as the joined drawing holds it: every express id it carries moved by `idOffset` (the element, its texture, its
 * representation item, its material: the ids the app's `applyFederationOffsetToMesh` moves), and marked with its model's index.
 * A copy; the vertex data is shared.
 */
export function meshAtOffset(mesh: MeshData, idOffset: number, modelIndex: number): MeshData {
  return {
    ...mesh,
    expressId: mesh.expressId + idOffset,
    modelIndex,
    ...(mesh.textureRef ? { textureRef: { ...mesh.textureRef, textureId: mesh.textureRef.textureId + idOffset } } : {}),
    ...(typeof mesh.geometryItemId === 'number' ? { geometryItemId: mesh.geometryItemId + idOffset } : {}),
    ...(typeof mesh.materialId === 'number' ? { materialId: mesh.materialId + idOffset } : {}),
  };
}

/** The index in `parts` (by `idOffset` ascending) of the model a joined id belongs to: the last whose offset is not above it. -1 for an id below them all. */
export function partIndexOfId(parts: readonly ModelPart[], id: number): number {
  let found = -1;
  for (let i = 0; i < parts.length && parts[i].idOffset <= id; i++) found = i;
  return found;
}

/** The model a joined id belongs to, or undefined for an id below every model's. */
export function partOfId(parts: readonly ModelPart[], id: number): ModelPart | undefined {
  return parts[partIndexOfId(parts, id)];
}

/** The id `part`'s own store knows a joined id by. */
export const homeId = (part: ModelPart, id: number): number => id - part.idOffset;

function largestId(meshes: readonly MeshData[]): number {
  let max = -1;
  for (const m of meshes) if (m.expressId > max) max = m.expressId;
  return max;
}

/** How close two site meshes' vertices lie, metres, for the two to be one ground carried twice. */
const SAME_GROUND_M = 0.001;

/**
 * Whether the site meshes `a` and `b` are the same ground: as many vertices and triangles, each vertex within `SAME_GROUND_M` of
 * its own. Their positions are one world frame: every linked model is meshed in the host's (`drawProjectForCheck`'s `linked`).
 */
function sameGround(a: MeshData, b: MeshData): boolean {
  const p = a.positions;
  const q = b.positions;
  if (p.length !== q.length || a.indices.length !== b.indices.length) return false;
  for (let i = 0; i < p.length; i++) if (Math.abs(p[i] - q[i]) > SAME_GROUND_M) return false;
  return true;
}

/**
 * `host` and the models `linked` to it as one model to draw. Throws when two models' ids overlap once moved by their offsets: a
 * drawing could then not tell whose element a line is, and would read it in the wrong model without saying so.
 */
export function joinModels(host: ModelPart, linked: readonly ModelPart[]): JoinedModels {
  const parts = [host, ...linked].sort((a, b) => a.idOffset - b.idOffset);
  for (let i = 1; i < parts.length; i++) {
    const before = parts[i - 1];
    if (before.idOffset + largestId(before.model.meshes) >= parts[i].idOffset) {
      throw new Error(`The models "${before.name}" and "${parts[i].name}" cannot be drawn together: their element ids overlap (offsets ${before.idOffset} and ${parts[i].idOffset}).`);
    }
  }
  const meshes: MeshData[] = [];
  const terrain: MeshData[] = [];
  const site: MeshData[] = [];
  const sites: MeshData[] = [];
  const buildingIds: number[] = [];
  // Beside a model whose storeys hold the building, one whose storeys hold nothing adds nothing to it, as in the app (`buildingFraming`).
  const outsideStoreys = parts.every((p) => p.model.outsideStoreys || !p.model.extent);
  parts.forEach((part, index) => {
    const typeOf = predefinedTypeReader(part.model.dataStore);
    for (const mesh of part.model.meshes) {
      const joined = meshAtOffset(mesh, part.idOffset, index);
      meshes.push(joined);
      // Read in its own model, by its own id: the joined id means nothing to a store.
      if (isTerrainMesh(mesh, typeOf)) terrain.push(joined);
      if (isSiteType(mesh.ifcType) && !sites.some((other) => sameGround(other, mesh))) {
        sites.push(mesh);
        site.push(joined);
      }
    }
    if (part.model.outsideStoreys && !outsideStoreys) return;
    // The building's elements of each model, as that model's own opening found them (`buildingElementIds`).
    const seen = new Set<number>();
    for (const mesh of part.model.buildingMeshes) {
      if (seen.has(mesh.expressId)) continue;
      seen.add(mesh.expressId);
      buildingIds.push(mesh.expressId + part.idOffset);
    }
  });
  const isTerrain = new Set(terrain);
  const { includeFarElements: includeFar, coordinateInfo } = host.model;
  // The models are meshed in the host's frame, so the host's offset places them all.
  const body = outsideStoreys && parts.some((p) => p.model.extent) ? mainBodyFrame(meshes, {
    whole: boxOfMeshes(meshes), offset: totalYupOffset(coordinateInfo), rotation: buildingRotationOf(coordinateInfo?.buildingRotation, meshes), includeFar,
  }) : undefined;
  const frame = buildingFrameOf(meshes, buildingIds, {
    includeFar,
    rotation: host.model.coordinateInfo?.buildingRotation,
    isTerrain: (mesh) => isTerrain.has(mesh),
    ...(body ? { body } : {}),
  });
  const farElements = frame.far.map((f): FarElementInfo => {
    const part = partOfId(parts, f.key);
    const entities = part?.model.dataStore.entities;
    const id = part ? homeId(part, f.key) : f.key;
    return { expressId: f.key, label: farElementLabel({ name: entities?.getName(id), type: entities?.getTypeName(id), globalId: entities?.getGlobalId(id) }), distance: f.distance };
  });
  const whole: OpenedModel = {
    projectName: host.model.projectName,
    storeys: parts.flatMap((p) => p.model.storeys),
    meshes,
    buildingMeshes: frame.buildingMeshes,
    extent: frame.extent,
    ...(body ? { outsideStoreys: true as const } : {}),
    geometryRead: parts.every((p) => p.model.geometryRead),
    farElements,
    includeFarElements: host.model.includeFarElements,
    ...(frame.foundationBottom !== undefined ? { foundationBottom: frame.foundationBottom } : {}),
    ...(frame.stairRanges ? { stairRanges: frame.stairRanges } : {}),
    proposalInput: host.model.proposalInput,
    dataStore: host.model.dataStore,
    ...(host.model.coordinateInfo ? { coordinateInfo: host.model.coordinateInfo } : {}),
  };
  return { whole, parts, host, terrain, site };
}
