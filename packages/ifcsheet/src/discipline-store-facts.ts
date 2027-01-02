/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a discipline plan's rule reads of an element (`readDisciplineFacts`), from a model the engine read: its parsed store, through the
 * headless list provider, which answers as the app's does (`list-provider.ts`).
 */

import type { IfcDataStore } from '@ifc-lite/parser';
import { disciplineDrawn, disciplineMeasured, disciplineOmits, hostOfFilling, readDisciplineFacts, rememberedFacts, type DrawsElement, type FactsSource } from './discipline-plan.js';
import type { DisciplineFacts } from './discipline-rule.js';
import type { PlanProjectView, ProjectLevel } from './document.js';
import { createHeadlessListProvider } from './list-provider.js';
import type { WallBearing } from './readiness.js';
import { wallBearingOf } from './wall-bearing.js';

/** `store` as the facts are read from it, by express id. */
export function storeFactsSource(store: IfcDataStore): FactsSource {
  const provider = createHeadlessListProvider(store);
  const hierarchy = store.spatialHierarchy;
  return {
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
}

/** The facts of the elements of `store`, by express id. */
export function storeFactsReader(store: IfcDataStore): (id: number) => DisciplineFacts | null {
  const source = storeFactsSource(store);
  return rememberedFacts((id) => readDisciplineFacts(source, id));
}

/** What the walls of `stores` say of LoadBearing, counted together. */
export function storeWallBearing(stores: readonly IfcDataStore[]): WallBearing {
  return wallBearingOf(stores.map((store) => ({ store, element: storeFactsSource(store).element })));
}

/** What a discipline plan of `store` draws, and what DIMALL measures of it; undefined for a plan of no discipline, whose whole drawing is read. */
export function disciplineReader(store: IfcDataStore, levels: readonly ProjectLevel[], guidOf: (id: number) => string | null): Record<'draws' | 'measures', (view: PlanProjectView) => DrawsElement | undefined> {
  const source = storeFactsSource(store);
  const facts = rememberedFacts((id) => readDisciplineFacts(source, id));
  let silent: boolean | undefined;
  const silentWallsBear = () => (silent ??= storeWallBearing([store]).bearing === 0);
  const draws = (view: PlanProjectView) => {
    const omits = disciplineOmits(view, levels, facts, silentWallsBear);
    return omits && disciplineDrawn(view, omits, guidOf);
  };
  return {
    draws,
    measures: (view) => {
      const drawn = draws(view);
      return drawn && disciplineMeasured(drawn, (id) => {
        const host = hostOfFilling(source, id);
        return host === undefined ? null : { id: host, className: source.element(host)?.className() ?? '' };
      });
    },
  };
}
