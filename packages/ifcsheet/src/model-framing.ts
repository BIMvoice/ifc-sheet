/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a drawing set is measured on, read from meshes and the ids of the building's elements among them: the building's box
 * without the small elements far from it, squared to the way it stands, with the ground it stands on, and how far down its
 * foundations go. One model is framed here (`modelOfStores`), and several models joined into one are framed here too
 * (`joinModels`), so the two measure a set by the one rule.
 */

import type { MeshData } from '@ifc-lite/geometry';
import { buildingRotationOf } from './building-axis.js';
import type { ModelExtent } from './drawing-set.js';
import { foundationBottomOf, stairRangesOf, type HeightRange } from './foundation-plan.js';
import { frameEntities } from './framing.js';
import { groundReachOf } from './ground-frame.js';
import { apartFromBody, type MainBody } from './main-body.js';
import { withSquareFrame } from './plan-orientation.js';

export interface BuildingFrame {
  /** The box the set is measured on; `null` when no element of `ids` has geometry. */
  extent: ModelExtent | null;
  /** The elements the extent leaves out as far away, farthest first, by the id their meshes carry. */
  far: { key: number; distance: number }[];
  /** The meshes of the elements `ids`, the far ones included. */
  buildingMeshes: MeshData[];
  /** How far down the foundations among the framed meshes go (`foundationBottomOf`); absent when there are none. */
  foundationBottom?: number;
  /** What the stairs and ramps among the framed meshes stand between (`stairRangesOf`); absent when there are none. */
  stairRanges?: HeightRange[];
}

export interface BuildingFrameOptions {
  /** Frame on everything, small far-away elements too. */
  includeFar: boolean;
  /** The rotation the model states for its building (`coordinateInfo.buildingRotation`), when it states one. */
  rotation?: number | null;
  /** Whether a mesh is terrain (`isTerrainMesh`): the ground the building stands on. */
  isTerrain: (mesh: MeshData) => boolean;
  /** The main body the set is measured on when no storey holds anything drawn (`mainBodyFrame`), in place of the box of `ids`. */
  body?: MainBody;
}

/** The frame of the building whose elements are `ids`, over `meshes` (ids as the meshes carry them). */
export function buildingFrameOf(meshes: MeshData[], ids: readonly number[], options: BuildingFrameOptions): BuildingFrame {
  const { body } = options;
  const framing = !body && ids.length && meshes.length ? frameEntities(meshes, ids, { includeFar: options.includeFar }) : null;
  // The terrain the building stands on is outside its extent but inside the frame of an elevation and a section, which draw it (#557).
  const ground = framing || body?.extent ? groundReachOf(meshes.filter(options.isTerrain)) : undefined;
  const framed = framing?.extent ?? null;
  const far = body ? apartFromBody(meshes, ids, body) : (framing?.farElements ?? []).map((f) => ({ key: f.key, distance: f.distance }));
  const inBuilding = new Set(ids);
  // The building's footprint in a plan square to it: the framed elements, without the far ones the extent leaves out.
  const left = new Set(far.map((f) => f.key));
  // Square to the way the model's walls run, else to the site's rotation (`buildingRotationOf`, which the app reads off the same meshes: a sample model turns its walls, not its site, and another turns its site and its building back against it).
  const framedMeshes = meshes.filter((m) => inBuilding.has(m.expressId) && !left.has(m.expressId));
  const squared = body ? body.extent : framed ? withSquareFrame(framed, framedMeshes, buildingRotationOf(options.rotation, meshes)) : null;
  const extent = squared && ground ? { ...squared, ground } : squared;
  // Over the meshes the extent is framed on: a stray footing the framing left out as far away decides no plan's depth. A main body has no lowest level whose plan would see down to them.
  const foundationBottom = body ? undefined : foundationBottomOf(framedMeshes);
  const stairRanges = body ? [] : stairRangesOf(framedMeshes);
  return { extent, far, buildingMeshes: meshes.filter((m) => inBuilding.has(m.expressId)), ...(foundationBottom !== undefined ? { foundationBottom } : {}), ...(stairRanges.length ? { stairRanges } : {}) };
}
