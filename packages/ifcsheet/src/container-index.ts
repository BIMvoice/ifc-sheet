/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The spatial containers of a parsed model as a view limits itself to them (#933): which containers an element is in, and which meshes
 * a view's `containers` leave out. The rule of what a container shows is `container-filter.ts`; this reads the model for it, and the
 * app, the CLI and MCP all read it here.
 *
 * An element is in its own container; the parts of an element (IfcRelAggregates) are in the container of the element they belong to; the
 * filling of an opening (IfcRelFillsElement) is in the container of the element the opening cuts (IfcRelVoidsElement), when it has none
 * of its own. A spatial element drawn itself (an IfcSpace) is in the container it is.
 */

import { RelationshipType } from '@ifc-lite/data';
import type { SpatialNode } from '@ifc-lite/data';
import type { IfcDataStore } from '@ifc-lite/parser';
import { containerShows, hasContainerFilter } from './container-filter.js';
import type { GlobalId, ViewGraphics } from './view-graphics-types.js';

/** The containers of one model. */
export interface ContainerIndex {
  /** The containers `expressId` is in, the nearest first up to the top (empty when it is in none). */
  chainOf(expressId: number): readonly GlobalId[];
  /** Every spatial container the model has (the IfcProject is the model, not a container). */
  known: ReadonlySet<GlobalId>;
}

const MAX_HOPS = 8;

/** The containers of `store`'s spatial hierarchy; chains are worked out once per element. */
export function containerIndexOf(store: IfcDataStore): ContainerIndex {
  const h = store.spatialHierarchy;
  const own = new Map<number, readonly GlobalId[]>();
  const known = new Set<GlobalId>();
  const walk = (node: SpatialNode, above: readonly GlobalId[]): void => {
    const globalId = store.entities.getGlobalId(node.expressId);
    if (!globalId || above.includes(globalId)) return;
    known.add(globalId);
    const chain = [globalId, ...above];
    own.set(node.expressId, chain);
    for (const child of node.children) walk(child, chain);
  };
  for (const child of h?.project?.children ?? []) walk(child, []);

  /** The express id of the container `expressId` is in: its own, its host's (a part, a filling) or itself (a space). */
  const containerOf = (expressId: number, seen = new Set<number>(), hops = 0): number | null => {
    if (seen.has(expressId) || hops > MAX_HOPS) return null;
    seen.add(expressId);
    const direct = h?.elementToContainer?.get(expressId) ?? h?.elementToStorey.get(expressId);
    if (direct !== undefined) return direct;
    const rel = store.relationships;
    const hosts = [
      ...rel.getRelated(expressId, RelationshipType.Aggregates, 'inverse'),
      // A filling is in the container of the element its opening cuts; an opening, in the one of its host.
      ...rel.getRelated(expressId, RelationshipType.FillsElement, 'inverse'),
      ...rel.getRelated(expressId, RelationshipType.VoidsElement, 'inverse'),
    ];
    for (const host of hosts) {
      const found = containerOf(host, seen, hops + 1);
      if (found !== null) return found;
    }
    return null;
  };

  const memo = new Map<number, readonly GlobalId[]>();
  return {
    known,
    chainOf(expressId) {
      const hit = own.get(expressId) ?? memo.get(expressId);
      if (hit) return hit;
      const container = containerOf(expressId);
      const chain = (container === null ? undefined : own.get(container)) ?? [];
      memo.set(expressId, chain);
      return chain;
    },
  };
}

/** The ids of `meshes` the view's containers leave out, for the generator to leave out of its input. Null when the view limits nothing or leaves nothing out. */
export function containerHiddenMeshIds(meshes: readonly { expressId: number }[] | undefined, graphics: ViewGraphics | undefined, chainOf: (expressId: number) => readonly GlobalId[]): Set<number> | null {
  if (!meshes || !hasContainerFilter(graphics)) return null;
  const hidden = new Set<number>();
  for (const m of meshes) if (!containerShows(graphics.containers, chainOf(m.expressId))) hidden.add(m.expressId);
  return hidden.size ? hidden : null;
}

/** `meshes` without what the view's containers leave out; the same array when the view limits nothing or `index` is not known (no model to read them from). */
export function meshesOfView<T extends { expressId: number }>(meshes: readonly T[], graphics: ViewGraphics | undefined, index: ContainerIndex | undefined): readonly T[] {
  if (!index) return meshes;
  const outside = containerHiddenMeshIds(meshes, graphics, index.chainOf);
  return outside ? meshes.filter((m) => !outside.has(m.expressId)) : meshes;
}
