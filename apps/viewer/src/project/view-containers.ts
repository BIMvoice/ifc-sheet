/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The spatial containers of the loaded models as a view limits itself to them (#933): the tree the card lists (IfcSite, IfcBuilding,
 * IfcBuildingStorey, IfcSpace… as the model names them), the containers an element is in, and the elements a view leaves out because
 * of them. The rule of what a container shows is the engine's (`container-filter.ts`); this reads the model for it.
 *
 * An element is in its own container; the parts of an element (IfcRelAggregates) are in the container of the element they belong to; the
 * filling of an opening (IfcRelFillsElement) is in the container of the element the opening cuts (IfcRelVoidsElement), when it has none
 * of its own. A spatial element drawn itself (an IfcSpace) is in the container it is.
 */

import type { SpatialNode } from '@ifc-lite/data';
import type { IfcDataStore } from '@ifc-lite/parser';
import { containerHiddenMeshIds, containerIndexOf, type ContainerIndex, type ContainerNode, type GlobalId, type ViewContainers } from '@bimvoice/ifcsheet';
import { useViewerStore } from '@/store';
import { modelGlobalIds } from './model-guids';
import type { ViewGraphics } from './types';

/** One container of a loaded model. */
export interface ContainerEntry {
  globalId: GlobalId;
  modelId: string;
  expressId: number;
  /** `IfcBuildingStorey`. */
  type: string;
  name: string;
  /** The GlobalId of the container it is in, or null at the top (a site, a building without a site). */
  parent: GlobalId | null;
  children: GlobalId[];
  /** Elements contained directly, and at any depth. */
  direct: number;
  total: number;
}

export interface ContainerTree {
  roots: GlobalId[];
  byId: ReadonlyMap<GlobalId, ContainerEntry>;
}

interface Built { models: unknown; version: number; tree: ContainerTree; indexes: Map<string, ContainerIndex>; chains: Map<number, readonly GlobalId[]>; all: Set<GlobalId> }
let built: Built | null = null;

/** Spaces and zones carry geometry of their own, so they stay in the tree when nothing is contained in them. */
const DRAWN_ITSELF = new Set(['IFCSPACE', 'IFCSPATIALZONE', 'IFCEXTERNALSPATIALELEMENT']);

function addNode(node: SpatialNode, store: IfcDataStore, modelId: string, parent: GlobalId | null, into: Map<GlobalId, ContainerEntry>, all: Set<GlobalId>): ContainerEntry | null {
  const globalId = store.entities.getGlobalId(node.expressId);
  if (!globalId) return null;
  all.add(globalId);
  const type = store.entities.getTypeName(node.expressId);
  const kids = node.children.map((c) => addNode(c, store, modelId, globalId, into, all)).filter((c): c is ContainerEntry => c !== null);
  const direct = node.elements.length;
  const total = direct + kids.reduce((n, k) => n + k.total, 0);
  // An empty branch (a storey nobody put anything in) is not offered; a space is its own drawing, so it stays.
  if (total === 0 && !DRAWN_ITSELF.has(type.toUpperCase())) return null;
  const entry: ContainerEntry = { globalId, modelId, expressId: node.expressId, type, name: node.name || node.longName || globalId, parent, children: kids.map((k) => k.globalId), direct, total };
  into.set(globalId, entry);
  return entry;
}

function build(): Built {
  const s = useViewerStore.getState();
  if (built && built.models === s.models && built.version === s.mutationVersion) return built;
  const byId = new Map<GlobalId, ContainerEntry>();
  const roots: GlobalId[] = [];
  const all = new Set<GlobalId>();
  for (const [modelId, model] of s.models) {
    const store = model.ifcDataStore;
    const project = store?.spatialHierarchy?.project;
    if (!store || !project) continue;
    // The IfcProject is the model, not a container to limit a drawing to: its children are the top.
    for (const child of project.children) {
      const entry = addNode(child, store, modelId, null, byId, all);
      if (entry) roots.push(entry.globalId);
    }
  }
  built = { models: s.models, version: s.mutationVersion, tree: { roots, byId }, indexes: new Map(), chains: new Map(), all };
  return built;
}

/** The containers of the loaded models: what the card lists. */
export function containerTree(): ContainerTree {
  return build().tree;
}

/** A container as the engine's tick edits take it: itself with its parents, and the containers below it. */
export function containerNodeOf(globalId: GlobalId): ContainerNode | null {
  const { byId } = build().tree;
  const entry = byId.get(globalId);
  if (!entry) return null;
  const chain: GlobalId[] = [];
  for (let at: ContainerEntry | undefined = entry; at && !chain.includes(at.globalId); at = at.parent ? byId.get(at.parent) : undefined) chain.push(at.globalId);
  const below: GlobalId[] = [];
  const walk = (e: ContainerEntry) => { for (const c of e.children) { below.push(c); const k = byId.get(c); if (k) walk(k); } };
  walk(entry);
  return { id: globalId, chain, below };
}

/** The engine's reading of a model's containers (`containerIndexOf`), made once per model while the tree stands. */
function indexOfModel(b: Built, modelId: string): ContainerIndex | null {
  const known = b.indexes.get(modelId);
  if (known) return known;
  const store = useViewerStore.getState().models.get(modelId)?.ifcDataStore;
  if (!store) return null;
  const index = containerIndexOf(store);
  b.indexes.set(modelId, index);
  return index;
}

/** The containers the element `modelId`:`expressId` is in, the nearest first up to the top (empty when it is in none). */
function chainOfElement(b: Built, modelId: string, expressId: number): readonly GlobalId[] {
  return indexOfModel(b, modelId)?.chainOf(expressId) ?? [];
}

/** The containers a renderer id is in, the nearest first up to the top (empty when it is in none). */
export function containerChainOfRenderId(renderId: number): readonly GlobalId[] {
  const b = build();
  const known = b.chains.get(renderId);
  if (known) return known;
  const ref = useViewerStore.getState().resolveGlobalIdFromModels(renderId);
  const chain = ref ? chainOfElement(b, ref.modelId, ref.expressId) : [];
  b.chains.set(renderId, chain);
  return chain;
}

/** The container an element, named by its GlobalId, is in (the nearest), or null. */
export function containerOfGlobalId(globalId: GlobalId): ContainerEntry | null {
  const b = build();
  const at = modelGlobalIds().get(globalId);
  const nearest = at ? chainOfElement(b, at.modelId, at.expressId)[0] : undefined;
  return (nearest && b.tree.byId.get(nearest)) || null;
}

/** The renderer ids `containers` leaves out of the drawing, for the generator to leave out of its input. Null when the view limits nothing. */
export function containerHiddenIds(meshes: readonly { expressId: number }[] | undefined, graphics: ViewGraphics | undefined): Set<number> | null {
  return containerHiddenMeshIds(meshes, graphics, containerChainOfRenderId);
}

/** Every spatial container of the loaded models, empty ones too. Before a model loads it is empty, and none of a view's containers is gone. */
export function knownContainers(): ReadonlySet<GlobalId> {
  return build().all;
}

export type { ViewContainers };
