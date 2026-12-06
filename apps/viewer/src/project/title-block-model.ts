/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The loaded model as the title block reads it (`ModelFacts`), and what every
 * sheet prints for the project: typed values over the mapped ones. Names,
 * descriptions and properties are read the way the labels read them
 * (`labels/label-element.ts`), so an edit in the Properties panel shows on
 * the sheets; the rest (address, OwnerHistory, actors) is read from the
 * record, which carries references the label reader leaves out.
 */

import { useMemo } from 'react';
import type { IfcDataStore } from '@ifc-lite/parser';
import { labelElementOf } from '@/labels/label-element';
import { readField } from '@bimvoice/ifcsheet';
import { useViewerStore } from '@/store';
import { useProjectStore } from './project-store';
import { effectiveFields, ENGINE_NAMES_EN, ENGINE_NAMES_RO, MODEL_ENTITIES, readStoreFacts, resolvedTitleBlock as engineResolvedTitleBlock, projectNameFromFile, SILENT_FACTS, type ModelEntity, type TitleBlockFacts as ModelFacts, type ResolvedField, type TitleSources } from '@bimvoice/ifcsheet';

/** The first loaded model that has a project. */
function projectStore(): { modelId: string; store: IfcDataStore } | null {
  for (const [modelId, model] of useViewerStore.getState().models) {
    const store = model.ifcDataStore;
    if (store?.source?.length && store.entityIndex?.byType.get('IFCPROJECT')?.length) return { modelId, store };
  }
  return null;
}

const LABEL_ATTRIBUTES = new Set(['Name', 'LongName', 'Description']);

/**
 * The facts of one model at one edit, shared by every caller: the issue run asks once per sheet and every mounted
 * title block asks again, and each fresh read would build an `EntityExtractor` and re-parse the same records.
 * A new model (another store) or an edit (`mutationVersion`) reads again.
 */
let shared: { store: IfcDataStore; modelId: string; version: number; facts: ModelFacts } | null = null;

/** True when a model is loaded and none carries an IFC project (glTF, LandXML, point clouds, IFCX without IfcProject): the title block has nothing to read. */
export function lacksProjectData(): boolean {
  return useViewerStore.getState().models.size > 0 && projectStore() === null;
}

/** The default project name in every language the engine names in: a project still carrying it has not been named. */
const UNTITLED = new Set([ENGINE_NAMES_EN['names.project.untitled'], ENGINE_NAMES_RO['names.project.untitled']]);

/** Whether the person gave the project a name of their own (not the untitled default). */
function projectNamed(): boolean {
  const name = useProjectStore.getState().name.trim();
  return name !== '' && !UNTITLED.has(name);
}

/**
 * A model with no IFC project reads silent, except for its file name, and only while the project has no name of its
 * own: a name the person gave the project comes before a file's (the title block falls back to it, `titleBlockOf`).
 */
function fileFacts(): ModelFacts {
  if (projectNamed()) return SILENT_FACTS;
  const first = [...useViewerStore.getState().models.values()].find((m) => !m.linked) ?? [...useViewerStore.getState().models.values()][0];
  // A LandXML file names its own project (#204); every other model offers its file name.
  const name = first?.landXmlDocument?.project?.name?.trim() || (first ? projectNameFromFile(first.name) : '');
  return name ? { ...SILENT_FACTS, file: () => name } : SILENT_FACTS;
}

/** The loaded model as `ModelFacts`, read once per model and edit; silent without one (a model without an IFC project offers its file name). */
export function modelFacts(): ModelFacts {
  const found = projectStore();
  if (!found) return fileFacts();
  const version = useViewerStore.getState().mutationVersion;
  if (!(shared && shared.store === found.store && shared.modelId === found.modelId && shared.version === version)) {
    shared = { store: found.store, modelId: found.modelId, version, facts: readModelFacts(found.modelId, found.store) };
  }
  return withFileName(shared.facts, found.modelId);
}

/**
 * An IFC project that names itself keeps its name (`project` reads the file last); one with no Name and no LongName
 * prints its file's name, never "Untitled project", as the command line does (`projectNameOf`). Not cached with the
 * facts: the project's own name, typed since, decides whether a file name is offered.
 */
function withFileName(facts: ModelFacts, modelId: string): ModelFacts {
  const name = projectNameFromFile(useViewerStore.getState().models.get(modelId)?.name);
  // Read lazily: the person's project name is read only when the sources before the file's name came up empty.
  return name ? { ...facts, file: () => (projectNamed() ? '' : name) } : facts;
}

/**
 * The model is read by the engine's reader (`packages/ifcsheet/src/title-block-records.ts`), the one the PDF uses; the app
 * only has the names, descriptions and properties read through the label reader, so an edit in the Properties panel shows.
 */
function readModelFacts(modelId: string, store: IfcDataStore): ModelFacts {
  const idOf = (on: ModelEntity): number | null => store.entityIndex.byType.get(on.toUpperCase())?.[0] ?? null;
  return readStoreFacts(store, {
    attribute: (_on, name, id) => (LABEL_ATTRIBUTES.has(name) ? labelElementOf(modelId, id)?.attribute(name as 'Name') ?? '' : undefined),
    property: (on, pset, property) => {
      for (const entity of on ? [on] : MODEL_ENTITIES) {
        const id = idOf(entity);
        const el = id === null ? null : labelElementOf(modelId, id);
        const value = el ? readField({ kind: 'property', set: pset, name: property, from: 'any' }, el) : undefined;
        if (value !== undefined && value !== null && value !== '') return String(value);
      }
      return '';
    },
  });
}

/** The fields the title block resolves, from the model and the project's typed values and mapping. */
export function resolvedTitleBlock(typed: Record<string, string> | undefined, custom: TitleSources | undefined, facts: ModelFacts = modelFacts()): Record<string, ResolvedField> {
  return engineResolvedTitleBlock(typed, custom, facts);
}

/** What every sheet prints for the project (before a sheet's own fields): typed over mapped. */
export function effectiveTitleBlock(typed?: Record<string, string>, custom?: TitleSources): Record<string, string> {
  const s = useProjectStore.getState();
  const t = typed ?? s.titleBlock;
  return effectiveFields(resolvedTitleBlock(t, custom ?? s.titleBlockSources), t);
}

/** The same, re-read when the typed values, the mapping, the models or an edit change. */
export function useResolvedTitleBlock(): Record<string, ResolvedField> {
  const typed = useProjectStore((s) => s.titleBlock);
  const custom = useProjectStore((s) => s.titleBlockSources);
  const models = useViewerStore((s) => s.models);
  const edits = useViewerStore((s) => s.mutationVersion);
  // The project's own name decides whether a file name is offered (`fileFacts`).
  const name = useProjectStore((s) => s.name);
  return useMemo(() => resolvedTitleBlock(typed, custom), [typed, custom, models, edits, name]);
}

export function useEffectiveTitleBlock(): Record<string, string> {
  const typed = useProjectStore((s) => s.titleBlock);
  const resolved = useResolvedTitleBlock();
  return useMemo(() => effectiveFields(resolved, typed), [resolved, typed]);
}

/**
 * The name the Project drawer is titled with: the project's own name, or, while it still carries the untitled default,
 * the name the title block prints (the model's IfcProject, or a file's name), so the two never read as different projects (#653).
 */
export function useProjectTitle(): string {
  const name = useProjectStore((s) => s.name);
  const block = useEffectiveTitleBlock();
  const trimmed = name.trim();
  if (trimmed !== '' && !UNTITLED.has(trimmed)) return name;
  return block.project?.trim() || name;
}
