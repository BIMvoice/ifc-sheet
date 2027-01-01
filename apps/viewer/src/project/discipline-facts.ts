/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a discipline plan leaves out, asked of the models as the session has them. The rule and the walk that reads its facts are
 * the engine's (`discipline-rule.ts`, `discipline-plan.ts` in `packages/ifcsheet`), which the command line and the MCP server
 * draw with too; here they read an element through the labels' element reader (`labels/label-element.ts`: the lists' data
 * provider, so an edited LoadBearing reads as it will export). And the view's omit predicate that `styledDrawing` takes.
 */

import { RelationshipType } from '@ifc-lite/data';
import { disciplineOmits, leftOutIds, readDisciplineFacts, rememberedFacts, type DisciplineFacts, type FactsSource } from '@bimvoice/ifcsheet';
import { labelElementOf } from '@/labels/label-element';
import { useViewerStore } from '@/store';
import { useProjectStore } from './project-store';
import { storeyOfElement } from './effective-storey';
import { modelLevels } from './model-levels';
import type { ProjectView } from './types';
import { drawnBySymbol } from './view-symbols';

export { factsOf, loadBearingOf } from '@bimvoice/ifcsheet';

/** The loaded model `modelId` as the facts are read from it, its session's edits included. */
function sessionSource(modelId: string): FactsSource {
  let elevations: Map<number, number> | undefined;
  return {
    element: (id) => labelElementOf(modelId, id),
    relatingOf: (id, type) => useViewerStore.getState().models.get(modelId)?.ifcDataStore?.relationships.getRelated(id, type, 'inverse')[0],
    storeyElevationOf(id) {
      const storeyId = storeyOfElement(modelId, id);
      if (storeyId === null) return null;
      elevations ??= new Map(modelLevels(modelId).map((l) => [l.expressId, l.elevation]));
      return elevations.get(storeyId) ?? null;
    },
  };
}

/**
 * A reader of the facts of drawn elements by renderer id, remembering what it
 * read: one pass over a drawing asks about the same element for every one of
 * its lines. Null for an id that is no element of a loaded model.
 */
function factsReader(): (renderId: number) => DisciplineFacts | null {
  const sources = new Map<string, FactsSource>();
  return rememberedFacts((renderId) => {
    const ref = useViewerStore.getState().resolveGlobalIdFromModels(renderId);
    if (!ref) return null;
    let source = sources.get(ref.modelId);
    if (!source) sources.set(ref.modelId, (source = sessionSource(ref.modelId)));
    return readDisciplineFacts(source, ref.expressId);
  });
}

/** The element whose opening the drawn element `renderId` fills (a door's or window's wall, a skylight's roof), by renderer id, with its class; null when the model names none. */
export function hostOfFilling(renderId: number): { renderId: number; className: string } | null {
  const ref = useViewerStore.getState().resolveGlobalIdFromModels(renderId);
  if (!ref) return null;
  const source = sessionSource(ref.modelId);
  const opening = source.relatingOf(ref.expressId, RelationshipType.FillsElement);
  const host = opening === undefined ? undefined : source.relatingOf(opening, RelationshipType.VoidsElement);
  if (host === undefined) return null;
  // A model's renderer ids are its express ids moved by one offset.
  return { renderId: renderId - ref.expressId + host, className: source.element(host)?.className() ?? '' };
}

const NONE: readonly number[] = [];

/** The elements of `meshes` a discipline plan leaves out, by renderer id: they hide nothing in it (the generator's `seeThrough`). Empty for any other view. */
export function disciplineLeftOut(view: ProjectView | undefined, meshes: readonly { expressId: number }[] | undefined): readonly number[] {
  const omits = disciplineOmits(view, useProjectStore.getState().levels, factsReader());
  return omits && meshes ? leftOutIds(meshes, omits) : NONE;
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
  const omits = disciplineOmits(view, useProjectStore.getState().levels, factsReader());
  if (!omits) return drawnBySymbol;
  if (view.discipline === 'roof') return omits;
  return (entityId, ifcType) => drawnBySymbol(entityId, ifcType) || omits(entityId);
}
