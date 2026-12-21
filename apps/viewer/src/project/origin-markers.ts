/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The origin markers a view leaves out: the object an office models at the project's zero point ("ROOT nulpunt"), a modelling
 * aid and not the building (`isOriginMarker` in `@bimvoice/ifcsheet`, which the engine's drawings and the set's framing leave
 * out too). The 3D view still shows it.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { IfcDataStore } from '@ifc-lite/parser';
import { isOriginMarker } from '@bimvoice/ifcsheet';
import { useViewerStore } from '@/store';

/** The store when it is a whole one that can name its elements (a test may hand over a stub with a spatial hierarchy only). */
const namingStore = (store: object | null | undefined): Pick<IfcDataStore, 'entities'> | null =>
  store && 'entities' in store && store.entities ? (store as Pick<IfcDataStore, 'entities'>) : null;

/** `meshes` without the origin markers, each read from the store of the model that owns it; the same array when it holds none. */
export function withoutOriginMarkers(meshes: MeshData[], legacy?: object | null): MeshData[] {
  if (!meshes.some((m) => m.ifcType?.toUpperCase() === 'IFCBUILDINGELEMENTPROXY')) return meshes;
  const state = useViewerStore.getState();
  const single = namingStore(legacy) ?? state.ifcDataStore;
  const nameOf = (mesh: MeshData): string | null => {
    // A federated model's mesh carries a global id; one no model owns is not read as a local id of the legacy store.
    const owner = state.models.size > 0 ? state.resolveGlobalIdFromModels(mesh.expressId) : null;
    const store = owner ? state.models.get(owner.modelId)?.ifcDataStore : state.models.size > 0 ? null : single;
    return store?.entities?.getName(owner?.expressId ?? mesh.expressId) ?? null;
  };
  const kept = meshes.filter((mesh) => !isOriginMarker(mesh.ifcType, mesh.ifcType?.toUpperCase() === 'IFCBUILDINGELEMENTPROXY' ? nameOf(mesh) : null));
  return kept.length === meshes.length ? meshes : kept;
}
