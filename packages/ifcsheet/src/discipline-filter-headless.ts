/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A discipline plan as `ifcsheet build` draws it: only the elements its discipline keeps (`discipline-filter.ts`), their
 * facts read off a model opened here, by the express id the drawings carry. The app reads the same facts the same way
 * (`readElementFacts`) through its own list provider and storeys, and leaves out the same elements of its plans' drawings
 * (`viewOmits`, `styledDrawing`): the cut faces and lines of every other element.
 */

import type { RelationshipType } from '@ifc-lite/data';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { IfcDataStore } from '@ifc-lite/parser';
import type { DisciplineId, PlanProjectView, ProjectLevel } from './document.js';
import { disciplineKeeps, disciplineModelOf, readElementFacts, type DisciplineElementFacts, type FactsElement } from './discipline-filter.js';
import { createHeadlessListProvider } from './list-provider.js';

/**
 * The facts of the elements of `dataStore` by express id, each read once. A storey's elevation is its level's among
 * `levels` (the set's, read from the same storeys as the app's level list), found by the storey's GlobalId.
 */
export function headlessFactsReader(dataStore: IfcDataStore, levels: readonly ProjectLevel[]): (expressId: number) => DisciplineElementFacts | null {
  const p = createHeadlessListProvider(dataStore);
  const elevationOf = new Map(levels.flatMap((l) => l.storeyGlobalIds.map((g) => [g, l.elevation] as const)));
  // An id that names no entity of the model ('Unknown' to the entity table) has no facts, and stays: as one the app cannot resolve to a model.
  const element = (id: number): FactsElement | null => (dataStore.entities.getTypeName(id) !== 'Unknown' ? {
    className: () => p.getEntityTypeName(id),
    attribute: (name) => (name === 'PredefinedType' ? p.getEntityPredefinedType?.(id) ?? '' : ''),
    propertySets: () => p.getPropertySets(id),
    typePropertySets: () => p.getTypePropertySets?.(id) ?? [],
  } : null);
  const source = {
    element,
    related: (id: number, type: RelationshipType): number | null => dataStore.relationships.getRelated(id, type, 'inverse')[0] ?? null,
    storeyElevation: (id: number): number | null => {
      const storey = dataStore.spatialHierarchy?.elementToStorey.get(id);
      return storey === undefined ? null : elevationOf.get(dataStore.entities.getGlobalId(storey)) ?? null;
    },
  };
  const known = new Map<number, DisciplineElementFacts | null>();
  return (id) => {
    if (!known.has(id)) known.set(id, readElementFacts(source, id));
    return known.get(id) ?? null;
  };
}

/** `drawing` of `view` without the cut faces and lines of the elements `discipline` does not keep; an element with no facts stays, as in the app. */
export function disciplineDrawing(drawing: Drawing2D, discipline: DisciplineId, view: PlanProjectView, levels: readonly ProjectLevel[], read: (expressId: number) => DisciplineElementFacts | null): Drawing2D {
  const model = disciplineModelOf(view, levels);
  const kept = new Map<number, boolean>();
  const keeps = (id: number): boolean => {
    let k = kept.get(id);
    if (k === undefined) {
      const facts = read(id);
      kept.set(id, (k = facts === null || disciplineKeeps(discipline, facts, model)));
    }
    return k;
  };
  return { ...drawing, cutPolygons: drawing.cutPolygons.filter((c) => keeps(c.entityId)), lines: drawing.lines.filter((l) => keeps(l.entityId)) };
}
