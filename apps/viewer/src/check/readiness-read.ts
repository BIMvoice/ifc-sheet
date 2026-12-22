/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The loaded models counted into `ModelFacts`. The counting moved to the engine package (`packages/ifcsheet/src/readiness-read.ts`, #164); this reads the stores and says how many storeys each model has, the ones created in this session included. */

import { readModelFacts, type FactSource } from '@bimvoice/ifcsheet/readiness-read';
import { estimatedAreas } from '@bimvoice/ifcsheet';
import { collectRoomRecords } from '@/urban/urban-models';
import { useViewerStore } from '@/store';
import { modelLevels } from '@/project/model-levels';
import { buildingFraming } from '@/project/model-rooms';
import { useProjectStore } from '@/project/project-store';
import { modelMeshes } from '@/draft-set/body';
import type { ModelFacts } from './readiness';

export { IFC_GUID, isPhysicalElement, readModelFacts } from '@bimvoice/ifcsheet/readiness-read';
export type { FactSource } from '@bimvoice/ifcsheet/readiness-read';

/** The facts of the models open now (hidden ones included: the set is drawn from all). */
export function currentModelFacts(): ModelFacts {
  const s = useViewerStore.getState();
  const sources: FactSource[] = [];
  for (const [modelId, model] of s.models) if (model.ifcDataStore) sources.push({ store: model.ifcDataStore, storeys: modelLevels(modelId).length });
  const facts = readModelFacts(sources);
  // The small elements the views are framed without (`buildingFraming`, the rule the command line frames by); none when the project frames on everything.
  const project = useProjectStore.getState();
  const far = project.includeFarElements === true ? [] : buildingFraming(project.levels, modelMeshes()).far;
  // The rooms measured from geometry: the same helper the command line asks, over the same rooms Au sums.
  const estimated = estimatedAreas(collectRoomRecords(project.levels).rooms);
  return { ...facts, ...(far.length > 0 ? { farElements: far } : {}), ...(estimated ? { estimatedAreas: estimated } : {}) };
}

/** What {@link currentModelFacts} reads, by identity: the facts stay the same while none of these changes. */
interface FactsOf { models: unknown; mutationViews: unknown; mutationVersion: number; includeFar: boolean; levels: unknown }

/**
 * The facts read, by the models they were read from. Held weakly: once a model is closed the store holds a new `models` map,
 * the list stops asking (it shows no facts for no model), and the old map, with every store and mesh the facts were read
 * from, is not kept here.
 */
let held = new WeakMap<object, { of: FactsOf; facts: ModelFacts }>();
let readFacts: () => ModelFacts = currentModelFacts;

/** For tests: replace how the facts are read (to count the reads), and forget the ones held. Returns the way back. */
export function setModelFactsReaderForTests(reader: () => ModelFacts): () => void {
  const before = readFacts;
  readFacts = reader;
  held = new WeakMap();
  return () => { readFacts = before; held = new WeakMap(); };
}

/** The measure a read leaves when the issue's measure asked for them (`issue/turns.ts`, whose prefix this carries). */
const FACTS_MEASURE = 'ifcsheet:issue:readiness-facts';

/**
 * {@link currentModelFacts}, read once per state of the models: the same models, edit (`mutationVersion`), levels and
 * framing choice give back the facts already read. A read walks every element and room of every model, and the list
 * that shows them is asked again for other reasons (a sheet, a view or a revision changed; the list was mounted
 * again), several times while a set is issued: those are answered from here.
 */
export function heldModelFacts(): ModelFacts {
  const viewer = useViewerStore.getState();
  const project = useProjectStore.getState();
  const of: FactsOf = { models: viewer.models, mutationViews: viewer.mutationViews, mutationVersion: viewer.mutationVersion, includeFar: project.includeFarElements === true, levels: project.levels };
  const key = typeof of.models === 'object' && of.models !== null ? of.models : null;
  const last = key ? held.get(key) : undefined;
  if (last && last.of.mutationViews === of.mutationViews && last.of.mutationVersion === of.mutationVersion && last.of.includeFar === of.includeFar && last.of.levels === of.levels) return last.facts;
  const timed = (globalThis as { __ifcsheetIssueTimeline?: boolean }).__ifcsheetIssueTimeline === true && typeof performance !== 'undefined' && typeof performance.measure === 'function';
  const start = timed ? performance.now() : 0;
  const facts = readFacts();
  if (timed) performance.measure(FACTS_MEASURE, { start, end: performance.now() });
  if (key) held.set(key, { of, facts });
  return facts;
}
