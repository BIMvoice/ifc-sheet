/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which elements of a parsed model are the building the drawing set is framed
 * on (#618). The engine (`openModel`) and the app (`buildingFraming` in
 * `project/model-rooms.ts`) both ask here, so the extent, and with it the
 * paper and the scale of every sheet, cannot differ between them.
 *
 * `only` is the storeys the caller wants, by GlobalId. Without it every storey
 * of the model counts: that is what the project's level list holds once it has
 * been read from the model, so a caller whose level list is not read yet (the
 * Wall starts the set the moment the geometry is in, before the project has
 * synced its levels) still frames on the building and not on the site around it.
 */

import { IfcTypeEnum, type SpatialNode } from '@ifc-lite/data';
import type { IfcDataStore } from '@ifc-lite/parser';
import { openingFillingsOf } from './opening-hosts.js';
import { isOriginMarker } from './origin-marker.js';
import { siteElementsInBuilding, type BuildingGeometry } from './site-in-building.js';
import { storeyElementIds } from './storey-elements.js';
import { predefinedTypeReader } from './terrain.js';

function storeysIn(node: SpatialNode, wanted: (id: number) => boolean, out: number[] = []): number[] {
  if (node.type === IfcTypeEnum.IfcBuildingStorey && wanted(node.expressId)) out.push(node.expressId);
  for (const child of node.children) storeysIn(child, wanted, out);
  return out;
}

/**
 * The express ids of the building's elements on the storeys of `only` (every storey when absent), as `storeyElementIds` reads them.
 * With the model's `geometry`, also what its site or building contains on their footprint (`siteElementsInBuilding`, #557).
 * Never an origin marker (`isOriginMarker`).
 */
export function buildingElementIds(store: IfcDataStore, only?: ReadonlySet<string>, geometry?: BuildingGeometry): number[] {
  const hierarchy = store.spatialHierarchy;
  if (!hierarchy) return [];
  const storeys = storeysIn(hierarchy.project, (id) => !only || only.has(store.entities.getGlobalId(id) ?? ''));
  const typeOf = (id: number) => store.entities.getTypeEnum(id);
  const predefined = predefinedTypeReader(store);
  const ids = storeyElementIds(hierarchy, storeys, typeOf, predefined, openingFillingsOf(store));
  const all = geometry ? [...ids, ...siteElementsInBuilding(hierarchy, ids, geometry, typeOf, predefined)] : ids;
  // An origin marker is a modelling aid, not the building: it is neither framed nor drawn (`isOriginMarker`).
  return all.filter((id) => !isOriginMarker(store.entities.getTypeName(id), store.entities.getName(id)));
}
