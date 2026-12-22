/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The facts a discipline plan's filter reads (`discipline-filter.ts` in the
 * engine), taken off the app's models through the labels' element reader
 * (`labels/label-element.ts`: the lists' data provider, so an edited
 * LoadBearing reads as it will export) and the storeys as edited in the
 * session, by the engine's one reading (`readElementFacts`, which
 * `ifcsheet build` reads its models with); and the view's omit predicate that
 * `styledDrawing` takes. A part of a wall or slab (IfcBuildingElementPart) is
 * its host's facts.
 */

import type { RelationshipType } from '@ifc-lite/data';
import { disciplineKeeps, disciplineModelOf, readElementFacts, type DisciplineElementFacts, type FactsSource } from '@bimvoice/ifcsheet';
import { labelElementOf } from '@/labels/label-element';
import { useViewerStore } from '@/store';
import { useProjectStore } from './project-store';
import { storeyOfElement } from './effective-storey';
import { modelLevels } from './model-levels';
import type { ProjectView } from './types';
import { drawnBySymbol } from './view-symbols';

type Resolved = { modelId: string; expressId: number };

/** Elevations of a model's storeys by express id, metres. */
function storeyElevations(modelId: string): Map<number, number> {
  return new Map(modelLevels(modelId).map((l) => [l.expressId, l.elevation]));
}

/** The app's models as the facts are read off them: the labels' element reader, a model's relations, and its storeys as edited. */
function appSource(elevations: Map<string, Map<number, number>>): FactsSource<Resolved> {
  return {
    element: (at) => labelElementOf(at.modelId, at.expressId),
    related: (at, type: RelationshipType) => {
      const id = useViewerStore.getState().models.get(at.modelId)?.ifcDataStore?.relationships.getRelated(at.expressId, type, 'inverse')[0];
      return id === undefined ? null : { modelId: at.modelId, expressId: id };
    },
    storeyElevation: (at) => {
      const storeyId = storeyOfElement(at.modelId, at.expressId);
      if (storeyId === null) return null;
      if (!elevations.has(at.modelId)) elevations.set(at.modelId, storeyElevations(at.modelId));
      return elevations.get(at.modelId)?.get(storeyId) ?? null;
    },
  };
}

/**
 * A reader of the facts of drawn elements by renderer id, remembering what it
 * read: one pass over a drawing asks about the same element for every one of
 * its lines. Null for an id that is no element of a loaded model.
 */
export function factsReader(): (renderId: number) => DisciplineElementFacts | null {
  const known = new Map<number, DisciplineElementFacts | null>();
  const source = appSource(new Map());
  return (renderId) => {
    if (known.has(renderId)) return known.get(renderId) ?? null;
    const ref = useViewerStore.getState().resolveGlobalIdFromModels(renderId);
    const facts = ref ? readElementFacts<Resolved>(source, ref) : null;
    known.set(renderId, facts);
    return facts;
  };
}

/**
 * What a view leaves out of its drawing beyond its hidden categories, for
 * `styledDrawing`: a plan draws its doors and windows from their symbols, not
 * their cut (except a roof plan, whose skylights have no symbol), and a
 * discipline plan draws only the elements its discipline keeps. Undefined
 * when the view leaves nothing out.
 */
export function viewOmits(view: ProjectView | undefined): ((entityId: number, ifcType: string | undefined) => boolean) | undefined {
  if (view?.kind !== 'plan') return undefined;
  const discipline = view.discipline;
  if (!discipline) return drawnBySymbol;
  const read = factsReader();
  const model = disciplineModelOf(view, useProjectStore.getState().levels);
  return (entityId, ifcType) => {
    if (discipline !== 'roof' && drawnBySymbol(entityId, ifcType)) return true;
    const facts = read(entityId);
    return facts !== null && !disciplineKeeps(discipline, facts, model);
  };
}
