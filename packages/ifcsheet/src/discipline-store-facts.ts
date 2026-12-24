/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a discipline plan's rule reads of an element (`readDisciplineFacts`), from a model the engine read: its parsed store, through the
 * headless list provider, which answers as the app's does (`list-provider.ts`).
 */

import type { IfcDataStore } from '@ifc-lite/parser';
import { readDisciplineFacts, rememberedFacts, type FactsSource } from './discipline-plan.js';
import type { DisciplineFacts } from './discipline-rule.js';
import { createHeadlessListProvider } from './list-provider.js';

/** The facts of the elements of `store`, by express id. */
export function storeFactsReader(store: IfcDataStore): (id: number) => DisciplineFacts | null {
  const provider = createHeadlessListProvider(store);
  const hierarchy = store.spatialHierarchy;
  const source: FactsSource = {
    element: (id) => (id < 0 ? null : {
      className: () => provider.getEntityTypeName(id),
      attribute: () => provider.getEntityPredefinedType?.(id) ?? '',
      propertySets: () => provider.getPropertySets(id),
      typePropertySets: () => provider.getTypePropertySets?.(id) ?? [],
    }),
    relatingOf: (id, type) => store.relationships?.getRelated(id, type, 'inverse')[0],
    storeyElevationOf: (id) => {
      const storey = hierarchy?.elementToStorey.get(id);
      return storey === undefined || !hierarchy?.byStorey.has(storey) ? null : hierarchy.storeyElevations.get(storey) ?? 0;
    },
  };
  return rememberedFacts((id) => readDisciplineFacts(source, id));
}
