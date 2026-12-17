/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which plates of a model are curtain wall panels. An IfcPlate is not one by definition: its PredefinedType says CURTAIN_PANEL or SHEET,
 * and a steel plate is a SHEET. A plate is a curtain panel when its own PredefinedType, or its type's, is CURTAIN_PANEL, or when it is
 * aggregated into an IfcCurtainWall (IfcRelAggregates, any depth). The element layer standard puts only those on A-GLAZ-CURT
 * (`dxf-export-options.ts`); the engine's sheets and the app's read this one rule.
 */

import { RelationshipType } from '@ifc-lite/data';
import type { IfcDataStore } from '@ifc-lite/parser';
import { predefinedTypeReader } from './terrain.js';

const CURTAIN_WALLS = ['IFCCURTAINWALL'];
const PLATES = ['IFCPLATE', 'IFCPLATESTANDARDCASE'];

const panelsByStore = new WeakMap<IfcDataStore, ReadonlySet<number>>();

/** The express ids of the curtain panels among the plates of `store`, read once per store. */
export function curtainPanelIdsOf(store: IfcDataStore): ReadonlySet<number> {
  const held = panelsByStore.get(store);
  if (held) return held;
  const ids = new Set<number>();
  const byType = store.entityIndex?.byType;
  if (byType) {
    const plates = new Set(PLATES.flatMap((t) => byType.get(t) ?? []));
    const typeOf = predefinedTypeReader(store);
    for (const id of plates) if (typeOf(id)?.toUpperCase() === 'CURTAIN_PANEL') ids.add(id);
    // Whatever is aggregated into a curtain wall, at any depth; a file's aggregation can loop, so each id is visited once.
    const graph = store.relationships;
    const seen = new Set<number>();
    const queue = CURTAIN_WALLS.flatMap((t) => [...(byType.get(t) ?? [])]);
    while (graph && queue.length > 0) {
      const id = queue.pop() as number;
      if (seen.has(id)) continue;
      seen.add(id);
      if (plates.has(id)) ids.add(id);
      queue.push(...graph.getRelated(id, RelationshipType.Aggregates, 'forward'));
    }
  }
  panelsByStore.set(store, ids);
  return ids;
}

/** The test `DxfSheetOptions.curtainPanelOf` takes for the plates of `store` (`curtainPanelIdsOf`). */
export function curtainPanelTest(store: IfcDataStore): (expressId: number) => boolean {
  const ids = curtainPanelIdsOf(store);
  return (id) => ids.has(id);
}
