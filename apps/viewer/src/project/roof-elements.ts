/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The roof elements of the loaded models, for a plan's overhead roof outline (`drawingWithOverheadRoof` in
 * `@bimvoice/ifcsheet`): the engine's one rule (`roofIdsOf`: an IfcRoof, what is aggregated into it, an IfcSlab ROOF),
 * read from the store of the model that owns each mesh.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { IfcDataStore } from '@ifc-lite/parser';
import { roofIdsOf } from '@bimvoice/ifcsheet';
import { useViewerStore } from '@/store';

/** The store when it is a whole one (a test may hand over a stub with a spatial hierarchy only, which knows no roof). */
const fullStore = (store: object | null | undefined): IfcDataStore | null => (store && 'entities' in store && store.entities ? (store as IfcDataStore) : null);

/**
 * Whether a mesh is a roof element. `legacy` is the single loaded model's store, read when no federated model is loaded
 * (global id = express id); it defaults to the viewer's own.
 */
export function roofTester(legacy?: object | null): (mesh: MeshData) => boolean {
  const state = useViewerStore.getState();
  const single = fullStore(legacy) ?? state.ifcDataStore;
  return (mesh) => {
    const owner = state.models.size > 0 ? state.resolveGlobalIdFromModels(mesh.expressId) : null;
    // A global id no federated model owns is not read as a local one from the legacy store.
    const store = owner ? state.models.get(owner.modelId)?.ifcDataStore : state.models.size > 0 ? null : single;
    if (!store?.entities) return false;
    return roofIdsOf(store).has(owner?.expressId ?? mesh.expressId);
  };
}
